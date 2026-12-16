import "server-only"
// lib/openaire/client.ts
// Direct HTTP client for the hosted OpenAIRE MCP (mcp-openaire, mcp-base) at
// openaire.mcp.alien.club.
//
// Streamable-HTTP / JSON-RPC 2.0, same transport as the data-cluster MCP — and,
// like it, STATEFUL: `initialize` returns an `Mcp-Session-Id` header every
// subsequent request must echo. It backs the background metadata resolver
// (lib/documents/resolver.ts) and the corpus_add DOI/id canonicalization. One
// tool does both jobs:
//   - openaire_get_research_product_details {identifier} — dereference a product
//     by EITHER a DOI or an OpenAIRE id (verified live: identifier accepts both).
//
// Auth: opaque service Bearer token (OPENAIRE_MCP_TOKEN). The mcp-base layer
// fronts the OpenAIRE Graph and returns a flattened product (see
// lib/openaire/types.ts). The MCP wraps payloads twice: JSON-RPC
// `result.content[0].text` holds a JSON string, which is either the old mcp-base
// envelope `{ success, data|error }` or the contract result object itself
// (SDS-1244). lib/mcp/tool-result.ts reads both; this client maps each to the
// internal product and each failure to the typed errors of lib/mcp/errors.ts.

import {
  MCP_CLIENT_NAME,
  MCP_CLIENT_VERSION,
  MCP_ERROR_BODY_PREVIEW_CHARS,
  MCP_ERROR_CODE,
  MCP_PROTOCOL_VERSION,
  MCP_SSE_DATA_PREFIX,
  OPENAIRE_MCP_RETRY_ATTEMPTS,
  OPENAIRE_MCP_RETRY_BASE_MS,
  OPENAIRE_MCP_RETRY_CAP_MS,
  OPENAIRE_MCP_TIMEOUT_MS,
  OPENAIRE_PRODUCT_DETAILS_TOOL,
  OPENAIRE_RESOLVE_CONCURRENCY,
  OPENAIRE_TEXT_SOURCE,
} from "@/lib/constants"
import { requireMcpEnv } from "@/lib/env"
import { withTimeout } from "@/lib/mcp/abort"
import {
  McpAuthError,
  McpError,
  McpInvalidRequestError,
  McpNotFoundError,
} from "@/lib/mcp/errors"
import { withConcurrency, withRetry } from "@/lib/mcp/retry"
import {
  readMcpToolResult,
  type McpFailedOutcome,
  type McpOkOutcome,
} from "@/lib/mcp/tool-result"
import { normalizeDoi, stripEntityPrefix } from "@/lib/mcp/vocab"
import {
  oaProductEnvelopeSchema,
  oaProductRecordSchema,
  type OaResearchProduct,
} from "@/lib/openaire/types"

// ---------------------------------------------------------------------------
// Result shape
// ---------------------------------------------------------------------------

/** Per-id outcome from resolveIds — ordered to match the input array. */
export type ResolveResult =
  | { id: string; ok: true; product: OaResearchProduct }
  | { id: string; ok: false; error: unknown }

function isTerminal(err: unknown): boolean {
  return (
    err instanceof McpAuthError ||
    err instanceof McpNotFoundError ||
    err instanceof McpInvalidRequestError
  )
}

// ---------------------------------------------------------------------------
// JSON-RPC envelopes
// ---------------------------------------------------------------------------

interface JsonRpcOk {
  jsonrpc: "2.0"
  id: string
  result: {
    content?: Array<{ type: string; text: string }>
    isError?: boolean
    structuredContent?: unknown
  }
}
interface JsonRpcErr {
  jsonrpc: "2.0"
  id: string
  error: { code: number; message: string }
}
type JsonRpcEnvelope = JsonRpcOk | JsonRpcErr

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export class OpenaireClient {
  private readonly baseUrl: string
  private readonly token: string
  private readonly signal: AbortSignal | undefined
  private sessionPromise: Promise<string | null> | null = null

  constructor(opts?: { signal?: AbortSignal }) {
    const env = requireMcpEnv()
    this.baseUrl = env.OPENAIRE_MCP_URL
    this.token = env.OPENAIRE_MCP_TOKEN
    this.signal = opts?.signal
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  /**
   * Dereference a batch of OpenAIRE ids to full products, bounded-concurrently.
   * Results are returned in input order (one entry per id). A per-id failure is
   * captured as `{ ok: false, error }` — the batch never rejects. Mirrors the
   * old BnfDirectClient.resolveArks() contract so the resolver drainer is a
   * near-mechanical swap.
   */
  async resolveIds(ids: string[]): Promise<ResolveResult[]> {
    const settled = await withConcurrency(
      ids,
      (id) => this.getResearchProduct(stripEntityPrefix(id)),
      OPENAIRE_RESOLVE_CONCURRENCY,
    )
    return settled.map((s, i) =>
      s.ok
        ? { id: ids[i], ok: true, product: s.value }
        : { id: ids[i], ok: false, error: s.error },
    )
  }

  /**
   * Fetch one research product by identifier — an OpenAIRE id OR a bare DOI
   * (the hosted `openaire_get_research_product_details` accepts both). Throws on
   * failure.
   */
  async getResearchProduct(identifier: string): Promise<OaResearchProduct> {
    const outcome = await this.callTool(OPENAIRE_PRODUCT_DETAILS_TOOL, {
      identifier,
    })
    return this.toProduct(outcome, identifier)
  }

  /**
   * Resolve a DOI to its canonical OpenAIRE id (bare). Returns null when the DOI
   * is unknown to the Graph. Used by corpus_add to canonicalize a DOI input
   * before inserting the stub row. `get_research_product_details` dereferences a
   * DOI directly, so a single call yields the canonical id.
   */
  async resolveDoi(doi: string): Promise<string | null> {
    const bare = normalizeDoi(doi)
    if (!bare) return null
    try {
      const product = await this.getResearchProduct(bare)
      return stripEntityPrefix(product.id)
    } catch (err) {
      // A DOI unknown to the Graph surfaces as not-found — treat as unresolved
      // rather than a hard error (corpus_add reports it in `unresolved`).
      if (err instanceof McpNotFoundError) return null
      throw err
    }
  }

  // -------------------------------------------------------------------------
  // Private
  // -------------------------------------------------------------------------

  /**
   * Map a successful `openaire_get_research_product_details` outcome to the
   * internal product, per wire shape. The envelope's `abstract` is the record's
   * prose. The contract's `text` is the prose only when `text_source` says so;
   * a `card` (the MCP's plain-text field summary for a record with no prose) is
   * never stored as an abstract.
   */
  private toProduct(outcome: McpOkOutcome, identifier: string): OaResearchProduct {
    const tool = OPENAIRE_PRODUCT_DETAILS_TOOL
    if (outcome.shape === "envelope") {
      const parsed = oaProductEnvelopeSchema.safeParse(outcome.data)
      if (!parsed.success) {
        throw new McpError(
          `${tool} returned no usable product for ${identifier}: ${parsed.error.message}`,
        )
      }
      return parsed.data
    }
    const parsed = oaProductRecordSchema.safeParse(outcome.data)
    if (!parsed.success) {
      throw new McpError(
        `${tool} returned no usable product for ${identifier}: ${parsed.error.message}`,
      )
    }
    const { text, text_source: textSource, ...rest } = parsed.data
    return {
      ...rest,
      abstract: textSource === OPENAIRE_TEXT_SOURCE.description ? text : null,
    }
  }

  /**
   * A failed tool result as the typed error the retry loop and callers expect.
   * Contract codes decide retryability: a `not_found`, a refused request or a
   * permission failure cannot change on a retry; everything else (upstream
   * outage, internal error, envelope or plain-text failure) is retried.
   */
  private failureError(name: string, failure: McpFailedOutcome): McpError {
    const message = `OpenAIRE MCP tool ${name} failed: ${failure.message}`
    switch (failure.code) {
      case MCP_ERROR_CODE.notFound:
        return new McpNotFoundError(message)
      case MCP_ERROR_CODE.invalidArgument:
        return new McpInvalidRequestError(message)
      case MCP_ERROR_CODE.permissionDenied:
        return new McpAuthError(message)
      default:
        return new McpError(message)
    }
  }

  private ensureSession(): Promise<string | null> {
    if (!this.sessionPromise) this.sessionPromise = this.openSession()
    return this.sessionPromise
  }

  private async openSession(): Promise<string | null> {
    const res = await fetch(this.baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${this.token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: crypto.randomUUID(),
        method: "initialize",
        params: {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: {},
          clientInfo: { name: MCP_CLIENT_NAME, version: MCP_CLIENT_VERSION },
        },
      }),
      signal: withTimeout(this.signal, OPENAIRE_MCP_TIMEOUT_MS),
    })
    if (res.status === 401 || res.status === 403) {
      throw new McpAuthError(`OpenAIRE MCP initialize auth failed (HTTP ${res.status})`)
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "")
      throw new McpError(
        `OpenAIRE MCP initialize failed (HTTP ${res.status}): ${body.slice(0, MCP_ERROR_BODY_PREVIEW_CHARS)}`,
      )
    }
    // Stateless mcp-base → no header; that's fine, callers omit it.
    return res.headers.get("mcp-session-id")
  }

  private async callTool(name: string, args: unknown): Promise<McpOkOutcome> {
    const outcome = await this.callToolWithRetry(name, args)
    // A soft failure (the tool answered `isError` false with a failure body) is
    // an answer, not a transport fault: it is raised here, after the retry loop,
    // so it is not retried (unchanged from before the contract).
    if (outcome.kind === "failed") throw this.failureError(name, outcome)
    return outcome
  }

  /**
   * One tools/call with exponential backoff. Returns the ok outcome or a soft
   * failure; transport faults, `isError` results and malformed results throw
   * (and are retried unless terminal).
   */
  private async callToolWithRetry(
    name: string,
    args: unknown,
  ): Promise<McpOkOutcome | McpFailedOutcome> {
    return withRetry(
      async () => {
        const id = crypto.randomUUID()
        const sessionId = await this.ensureSession()
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${this.token}`,
        }
        if (sessionId) headers["Mcp-Session-Id"] = sessionId

        const res = await fetch(this.baseUrl, {
          method: "POST",
          headers,
          body: JSON.stringify({
            jsonrpc: "2.0",
            id,
            method: "tools/call",
            params: { name, arguments: args },
          }),
          signal: withTimeout(this.signal, OPENAIRE_MCP_TIMEOUT_MS),
        })

        if (res.status === 401 || res.status === 403) {
          throw new McpAuthError(`OpenAIRE MCP auth failed (HTTP ${res.status}) calling ${name}`)
        }
        if (res.status === 404) {
          throw new McpNotFoundError(`OpenAIRE MCP returned 404 for tool ${name}`)
        }
        if (res.status === 400) {
          // Likely a stale session — drop it so the retry re-initializes.
          this.sessionPromise = null
          const body = await res.text().catch(() => "")
          throw new McpError(`OpenAIRE MCP HTTP 400 calling ${name}: ${body.slice(0, MCP_ERROR_BODY_PREVIEW_CHARS)}`)
        }
        if (!res.ok) {
          throw new McpError(`OpenAIRE MCP HTTP ${res.status} calling ${name}`)
        }

        const ct = res.headers.get("content-type") ?? ""
        let envelope: JsonRpcEnvelope
        if (ct.includes("text/event-stream")) {
          const text = await res.text()
          const dataLine = text.split("\n").find((l) => l.startsWith(MCP_SSE_DATA_PREFIX))
          if (!dataLine) {
            throw new McpError(`OpenAIRE MCP SSE response had no data line for ${name}`)
          }
          envelope = JSON.parse(dataLine.slice(MCP_SSE_DATA_PREFIX.length)) as JsonRpcEnvelope
        } else {
          envelope = (await res.json()) as JsonRpcEnvelope
        }

        if ("error" in envelope) {
          throw new McpError(`OpenAIRE MCP JSON-RPC error for ${name}: ${envelope.error.message}`)
        }
        const outcome = readMcpToolResult({
          isError: envelope.result?.isError,
          text: envelope.result?.content?.[0]?.text,
          structuredContent: envelope.result?.structuredContent,
        })
        switch (outcome.kind) {
          case "ok":
            return outcome
          case "failed":
            if (envelope.result?.isError === true) throw this.failureError(name, outcome)
            return outcome
          case "malformed":
            throw new McpError(
              `OpenAIRE MCP returned a malformed result for ${name}: ${outcome.reason}`,
            )
        }
      },
      {
        attempts: OPENAIRE_MCP_RETRY_ATTEMPTS,
        baseMs: OPENAIRE_MCP_RETRY_BASE_MS,
        capMs: OPENAIRE_MCP_RETRY_CAP_MS,
        isTerminal,
      },
    )
  }
}
