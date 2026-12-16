import "server-only"
// lib/mcp/tool-result.ts
// The single reader of an MCP `tools/call` result, for both wire shapes an MCP
// server answers today (SDS-1244, MCP result contract):
//
//   envelope  the shape every MCP answered before the contract:
//             success  `{ "success": true, "data": {...}, <siblings> }`
//             failure  `{ "success": false, "error": "...", "status_code"?, "problems"? }`
//                      either with `isError` false (a soft failure) or true
//   contract  the result object itself at the root; a failure carries `isError`
//             and `{ "error": { "message", "code"?, "status_code"?, "problems"? } }`
//
// Detection is on the parsed body, never on the server version: a boolean root
// `success` is an envelope, anything else is a contract object (a contract body
// never carries a root `success`). A protocol-level refusal (bad arguments,
// suspended profile, gateway reply) stays plain text on both shapes.
//
// Pure: no I/O, no throw. Each caller maps the outcome to its own error taxonomy.
//
// REMOVAL CONDITION (not a ticket): drop every `envelope` branch below, and the
// envelope schemas of the callers, only when every MCP this app calls answers the
// contract shape in prod and the plan's removal checklist
// (ai-memories/tech/platform/mcp-citation-contract/plan/02-consumers-dual-shape.md §4)
// holds, each item read by command the day of the removal.
//
// Byte-identical copy of the bnf demo's lib/mcp/tool-result.ts: the two demos
// share no package.

import { MCP_RESULT_KEY } from "@/lib/constants"

export type McpResultShape = "envelope" | "contract"

/** What the JSON-RPC `result` of a `tools/call` hands to the reader. */
export interface McpToolResultInput {
  isError?: boolean
  /** `content[0].text`, when the result has a text block. */
  text: string | undefined
  structuredContent?: unknown
}

export type McpToolOutcome =
  | {
      kind: "ok"
      shape: McpResultShape
      /** envelope: the `data` value; contract: the result object itself. */
      data: unknown
      /** The JSON object at the top: the envelope (siblings of `data`) or the contract object. */
      root: Readonly<Record<string, unknown>>
      notices: readonly string[]
    }
  | {
      kind: "failed"
      /** `text` = a plain-text failure (no JSON body), e.g. a protocol-level refusal. */
      shape: McpResultShape | "text"
      message: string
      /** Contract `error.code`; null on the envelope and on plain text. */
      code: string | null
      statusCode: number | null
      problems: readonly string[]
    }
  | { kind: "malformed"; reason: string }

export type McpOkOutcome = Extract<McpToolOutcome, { kind: "ok" }>
export type McpFailedOutcome = Extract<McpToolOutcome, { kind: "failed" }>

type JsonObject = Record<string, unknown>

const NO_FAILURE_MESSAGE = "the tool reported an error without a message"

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** The parsed JSON object of `text`, or null when it is not a JSON object. */
function parseJsonObject(text: string): JsonObject | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (err) {
    // Not JSON is a legitimate input here (plain-text refusals, markdown mode);
    // only a real parse failure lands in this branch.
    if (err instanceof SyntaxError) return null
    throw err
  }
  return isJsonObject(parsed) ? parsed : null
}

/**
 * structuredContent when it is a real result object: FastMCP's wrap of a text
 * result (`{ result: "<json string>" }`) is the text again, not an object.
 */
function realStructuredContent(structured: unknown): JsonObject | null {
  if (!isJsonObject(structured)) return null
  const keys = Object.keys(structured)
  const wrapped =
    keys.length === 1 &&
    keys[0] === MCP_RESULT_KEY.wrappedResult &&
    typeof structured[MCP_RESULT_KEY.wrappedResult] === "string"
  return wrapped ? null : structured
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null
}

function stringList(value: unknown): readonly string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : []
}

function integerOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) ? value : null
}

/** Envelope failure: `{ success: false, error, status_code?, problems? }`. */
function envelopeFailure(body: JsonObject, fallbackMessage: string): McpFailedOutcome {
  const error = body[MCP_RESULT_KEY.error]
  const message =
    nonEmptyString(error) ??
    (isJsonObject(error) ? nonEmptyString(error[MCP_RESULT_KEY.message]) : null) ??
    fallbackMessage
  return {
    kind: "failed",
    shape: "envelope",
    message,
    code: null,
    statusCode: integerOrNull(body[MCP_RESULT_KEY.statusCode]),
    problems: stringList(body[MCP_RESULT_KEY.problems]),
  }
}

/** Contract failure: `{ error: { message, code?, status_code?, problems? } }`. */
function contractFailure(error: JsonObject, fallbackMessage: string): McpFailedOutcome {
  return {
    kind: "failed",
    shape: "contract",
    message: nonEmptyString(error[MCP_RESULT_KEY.message]) ?? fallbackMessage,
    code: nonEmptyString(error[MCP_RESULT_KEY.code]),
    statusCode: integerOrNull(error[MCP_RESULT_KEY.statusCode]),
    problems: stringList(error[MCP_RESULT_KEY.problems]),
  }
}

function failureOfErrorResult(text: string | undefined): McpFailedOutcome {
  const body = text === undefined ? null : parseJsonObject(text)
  const fallbackMessage = text ?? NO_FAILURE_MESSAGE
  if (body !== null) {
    if (typeof body[MCP_RESULT_KEY.success] === "boolean") {
      return envelopeFailure(body, fallbackMessage)
    }
    const error = body[MCP_RESULT_KEY.error]
    if (isJsonObject(error)) return contractFailure(error, fallbackMessage)
  }
  return {
    kind: "failed",
    shape: "text",
    message: fallbackMessage,
    code: null,
    statusCode: null,
    problems: [],
  }
}

function okOutcome(shape: McpResultShape, data: unknown, root: JsonObject): McpOkOutcome {
  return {
    kind: "ok",
    shape,
    data,
    root,
    notices: stringList(root[MCP_RESULT_KEY.notices]),
  }
}

/** One reading of a tools/call result, both shapes. */
export function readMcpToolResult(result: McpToolResultInput): McpToolOutcome {
  if (result.isError === true) return failureOfErrorResult(result.text)

  const textBody = result.text === undefined ? null : parseJsonObject(result.text)
  const body = textBody ?? realStructuredContent(result.structuredContent)
  if (body === null) {
    return {
      kind: "malformed",
      reason: "the result has neither a JSON text block nor a structuredContent object",
    }
  }

  if (MCP_RESULT_KEY.success in body) {
    const success = body[MCP_RESULT_KEY.success]
    if (typeof success !== "boolean") {
      return { kind: "malformed", reason: "the root `success` is not a boolean" }
    }
    if (!success) return envelopeFailure(body, "the tool answered success:false without an error")
    if (!(MCP_RESULT_KEY.data in body)) {
      return { kind: "malformed", reason: "an envelope with success:true carries no `data`" }
    }
    return okOutcome("envelope", body[MCP_RESULT_KEY.data], body)
  }

  // A contract body is the result object itself; a root `error` object without
  // `isError` still breaks the contract (C1), so it is a failure, never data.
  const error = body[MCP_RESULT_KEY.error]
  if (isJsonObject(error)) {
    return contractFailure(error, "the tool answered an error body without isError")
  }
  return okOutcome("contract", body, body)
}
