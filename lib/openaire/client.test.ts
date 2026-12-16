// lib/openaire/client.test.ts
// OpenaireClient against both wire shapes of mcp-openaire (SDS-1244): the old
// envelope (captured from prod) and the contract object (built from the frozen
// plan shapes). `fetch` is stubbed; see lib/openaire/fixtures/README.md.

import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { after, afterEach, before, beforeEach, describe, it } from "node:test"

import { OPENAIRE_MCP_RETRY_ATTEMPTS, OPENAIRE_PRODUCT_DETAILS_TOOL } from "@/lib/constants"
import { McpAuthError, McpError, McpInvalidRequestError, McpNotFoundError } from "@/lib/mcp/errors"
import { normalizeDocument } from "@/lib/mcp/normalize"
import type { OpenaireClient as OpenaireClientType } from "@/lib/openaire/client"

const FIXTURES = path.join(process.cwd(), "lib", "openaire", "fixtures")
const TOOL = OPENAIRE_PRODUCT_DETAILS_TOOL
/** The prod fixture's description is a full abstract, far longer than any card line. */
const FULL_ABSTRACT_MIN_CHARS = 1_000
const PROD_DOI = "10.1038/s41586-021-03819-2"

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(path.join(FIXTURES, name), "utf8"))
}

let OpenaireClient: typeof OpenaireClientType
const realFetch = globalThis.fetch
let toolCalls = 0
let toolResult: unknown

function jsonRpc(result: unknown): Response {
  return new Response(JSON.stringify({ jsonrpc: "2.0", id: "x", result }), {
    status: 200,
    headers: { "content-type": "application/json" },
  })
}

function serve(name: string): void {
  toolResult = fixture(name)
}

before(async () => {
  // lib/env.ts parses process.env at import time: set it before the first import.
  Object.assign(process.env, {
    DATABASE_URL: "postgresql://test:test@localhost:5432/test",
    BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-0",
    BETTER_AUTH_URL: "http://localhost:3000",
    ANTHROPIC_API_KEY: "test",
    APP_URL: "http://localhost:3000",
    OPENAIRE_MCP_URL: "http://openaire.test/mcp",
    OPENAIRE_MCP_TOKEN: "test-token",
  })
  ;({ OpenaireClient } = await import("@/lib/openaire/client"))
})

beforeEach(() => {
  toolCalls = 0
  globalThis.fetch = async (_input, init) => {
    const body = JSON.parse(String(init?.body)) as { method: string; params?: { name?: string } }
    if (body.method === "initialize") return jsonRpc({})
    assert.equal(body.method, "tools/call")
    assert.equal(body.params?.name, TOOL)
    toolCalls++
    return jsonRpc(toolResult)
  }
})

afterEach(() => {
  globalThis.fetch = realFetch
})

after(() => {
  globalThis.fetch = realFetch
})

describe("OpenaireClient.getResearchProduct: envelope (prod today)", () => {
  it("returns the product with the record's abstract", async () => {
    serve("envelope/get_research_product_details.json")
    const product = await new OpenaireClient().getResearchProduct(PROD_DOI)
    assert.equal(product.id, "doi_dedup___::79deebd6096b05aec00813b7000c010a")
    assert.equal(product.title, "Highly accurate protein structure prediction with AlphaFold")
    assert.equal(product.doi, PROD_DOI)
    assert.match(product.abstract ?? "", /Proteins are essential to life/)
    assert.equal(toolCalls, 1)
  })

  it("throws McpError on a soft failure (isError false, success:false) without retrying", async () => {
    serve("envelope/get_research_product_details.unknown.json")
    const client = new OpenaireClient()
    await assert.rejects(
      client.getResearchProduct("10.9999/does-not-exist-sds1244"),
      (err: unknown) =>
        err instanceof McpError &&
        !(err instanceof McpNotFoundError) &&
        /Product not found/.test(err.message),
    )
    assert.equal(toolCalls, 1)
  })

  it("resolveDoi rethrows the soft failure of an unknown DOI (unchanged on the envelope)", async () => {
    serve("envelope/get_research_product_details.unknown.json")
    await assert.rejects(new OpenaireClient().resolveDoi("10.9999/does-not-exist-sds1244"), McpError)
  })
})

describe("OpenaireClient.getResearchProduct: contract", () => {
  it("returns the same product as the envelope, abstract = text of a description", async () => {
    serve("envelope/get_research_product_details.json")
    const fromEnvelope = await new OpenaireClient().getResearchProduct(PROD_DOI)
    serve("contract/get_research_product_details.json")
    const fromContract = await new OpenaireClient().getResearchProduct(PROD_DOI)

    assert.equal(fromContract.id, fromEnvelope.id)
    assert.equal(fromContract.title, fromEnvelope.title)
    assert.equal(fromContract.doi, fromEnvelope.doi)
    assert.equal(fromContract.abstract, fromEnvelope.abstract)
    assert.ok(fromContract.abstract && fromContract.abstract.length > FULL_ABSTRACT_MIN_CHARS)
    assert.equal(fromContract.url, fromEnvelope.url)
    assert.deepEqual(fromContract.metrics, fromEnvelope.metrics)
    assert.equal(normalizeDocument(fromContract)?.abstract, normalizeDocument(fromEnvelope)?.abstract)
  })

  it("never stores a card as the abstract (text_source: card)", async () => {
    serve("contract/get_research_product_details.card.json")
    const product = await new OpenaireClient().getResearchProduct(PROD_DOI)
    assert.equal(product.abstract, null)
    assert.equal(product.title, "Highly accurate protein structure prediction with AlphaFold")
    assert.equal(normalizeDocument(product)?.abstract, null)
  })

  it("keeps the fields the app does not read in the product, for rawMetadata", async () => {
    serve("contract/get_research_product_details.json")
    const product = await new OpenaireClient().getResearchProduct(PROD_DOI)
    assert.match(String(Reflect.get(product, "explore_url")), /^https:\/\/explore\.openaire\.eu\//)
  })

  it("rejects a record without the required text_source, without retrying", async () => {
    serve("contract/get_research_product_details.missing_text_source.json")
    await assert.rejects(
      new OpenaireClient().getResearchProduct(PROD_DOI),
      (err: unknown) => err instanceof McpError && /text_source/.test(err.message),
    )
    assert.equal(toolCalls, 1)
  })

  it("rejects a record without an id, without retrying", async () => {
    serve("contract/get_research_product_details.missing_id.json")
    await assert.rejects(
      new OpenaireClient().getResearchProduct(PROD_DOI),
      (err: unknown) => err instanceof McpError && /\bid\b/.test(err.message),
    )
    assert.equal(toolCalls, 1)
  })

  it("reads a body with a root success as an envelope: no data is malformed", async () => {
    serve("contract/get_research_product_details.root_success.json")
    await assert.rejects(
      new OpenaireClient().getResearchProduct(PROD_DOI),
      (err: unknown) => err instanceof McpError && /malformed/.test(err.message),
    )
    assert.equal(toolCalls, OPENAIRE_MCP_RETRY_ATTEMPTS)
  })
})

describe("OpenaireClient: contract failures", () => {
  it("not_found is terminal: one call, McpNotFoundError", async () => {
    serve("contract/get_research_product_details.not_found.json")
    await assert.rejects(new OpenaireClient().getResearchProduct("10.9999/x"), McpNotFoundError)
    assert.equal(toolCalls, 1)
  })

  it("resolveDoi returns null on not_found, with one call", async () => {
    serve("contract/get_research_product_details.not_found.json")
    assert.equal(await new OpenaireClient().resolveDoi("10.9999/does-not-exist-sds1244"), null)
    assert.equal(toolCalls, 1)
  })

  it("resolveDoi returns the bare OpenAIRE id of a contract record", async () => {
    serve("contract/get_research_product_details.json")
    assert.equal(
      await new OpenaireClient().resolveDoi(PROD_DOI),
      "doi_dedup___::79deebd6096b05aec00813b7000c010a",
    )
  })

  it("resolveIds reports not_found per id without retrying", async () => {
    serve("contract/get_research_product_details.not_found.json")
    const [result] = await new OpenaireClient().resolveIds(["50|doi_dedup___::gone"])
    assert.equal(result.ok, false)
    if (result.ok) return
    assert.ok(result.error instanceof McpNotFoundError)
    assert.equal(toolCalls, 1)
  })

  it("invalid_argument is terminal: McpInvalidRequestError, one call", async () => {
    serve("contract/get_research_product_details.invalid_argument.json")
    await assert.rejects(new OpenaireClient().getResearchProduct(""), McpInvalidRequestError)
    assert.equal(toolCalls, 1)
  })

  it("permission_denied is terminal: McpAuthError, one call", async () => {
    serve("contract/get_research_product_details.permission_denied.json")
    await assert.rejects(new OpenaireClient().getResearchProduct(PROD_DOI), McpAuthError)
    assert.equal(toolCalls, 1)
  })

  it("upstream_unavailable is retried 3 times, then McpError", async () => {
    serve("contract/get_research_product_details.upstream_unavailable.json")
    await assert.rejects(
      new OpenaireClient().getResearchProduct(PROD_DOI),
      (err: unknown) =>
        err instanceof McpError &&
        !(err instanceof McpNotFoundError) &&
        /OpenAIRE Graph is unavailable/.test(err.message),
    )
    assert.equal(toolCalls, OPENAIRE_MCP_RETRY_ATTEMPTS)
  })

  it("a plain-text isError (protocol refusal) is a retried McpError carrying the text", async () => {
    serve("contract/protocol_refusal.json")
    await assert.rejects(
      new OpenaireClient().getResearchProduct(PROD_DOI),
      (err: unknown) => err instanceof McpError && /'identifier' is a required property/.test(err.message),
    )
    assert.equal(toolCalls, OPENAIRE_MCP_RETRY_ATTEMPTS)
  })
})
