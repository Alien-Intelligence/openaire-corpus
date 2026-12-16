// lib/mcp/tool-result.test.ts
// readMcpToolResult over both wire shapes (SDS-1244): the old envelope and the
// contract object, successes and failures.

import assert from "node:assert/strict"
import { describe, it } from "node:test"

import { readMcpToolResult } from "@/lib/mcp/tool-result"

const json = (value: unknown): string => JSON.stringify(value)

describe("readMcpToolResult: success", () => {
  it("reads an envelope: data, siblings as root, notices", () => {
    const body = { success: true, data: { id: "a" }, notices: ["quota at 90%", 7], warnings: ["w"] }
    const outcome = readMcpToolResult({ text: json(body) })
    assert.equal(outcome.kind, "ok")
    if (outcome.kind !== "ok") return
    assert.equal(outcome.shape, "envelope")
    assert.deepEqual(outcome.data, { id: "a" })
    assert.deepEqual(outcome.root, body)
    assert.deepEqual(outcome.notices, ["quota at 90%"])
  })

  it("reads a contract object: the object is both data and root", () => {
    const body = { results: [{ id: "a" }], pagination: { total: 1 } }
    const outcome = readMcpToolResult({ text: json(body), structuredContent: body })
    assert.equal(outcome.kind, "ok")
    if (outcome.kind !== "ok") return
    assert.equal(outcome.shape, "contract")
    assert.deepEqual(outcome.data, body)
    assert.deepEqual(outcome.root, body)
    assert.deepEqual(outcome.notices, [])
  })

  it("ignores FastMCP's { result: <string> } wrap of structuredContent", () => {
    const body = { success: true, data: { id: "a" } }
    const outcome = readMcpToolResult({
      text: json(body),
      structuredContent: { result: json(body) },
    })
    assert.equal(outcome.kind, "ok")
    if (outcome.kind !== "ok") return
    assert.equal(outcome.shape, "envelope")
  })

  it("falls back to a real structuredContent object when the text is not JSON", () => {
    const body = { id: "a", text: "t" }
    const outcome = readMcpToolResult({ text: "# markdown", structuredContent: body })
    assert.equal(outcome.kind, "ok")
    if (outcome.kind !== "ok") return
    assert.equal(outcome.shape, "contract")
    assert.deepEqual(outcome.data, body)
  })

  it("is malformed when neither the text nor structuredContent is an object", () => {
    assert.equal(readMcpToolResult({ text: "# markdown" }).kind, "malformed")
    assert.equal(readMcpToolResult({ text: undefined }).kind, "malformed")
    assert.equal(readMcpToolResult({ text: "[1, 2]" }).kind, "malformed")
    assert.equal(
      readMcpToolResult({ text: "# markdown", structuredContent: { result: "x" } }).kind,
      "malformed",
    )
  })

  it("is malformed on an envelope with success:true and no data", () => {
    assert.equal(readMcpToolResult({ text: json({ success: true, id: "a" }) }).kind, "malformed")
  })

  it("is malformed on a non-boolean root success", () => {
    assert.equal(readMcpToolResult({ text: json({ success: "yes", data: {} }) }).kind, "malformed")
  })
})

describe("readMcpToolResult: failure", () => {
  it("reads a contract failure with isError: message, code, status_code, problems", () => {
    const outcome = readMcpToolResult({
      isError: true,
      text: json({
        error: {
          message: "bad query",
          code: "invalid_argument",
          status_code: 400,
          problems: ["'OR' must be lowercase", 3],
        },
      }),
    })
    assert.deepEqual(outcome, {
      kind: "failed",
      shape: "contract",
      message: "bad query",
      code: "invalid_argument",
      statusCode: 400,
      problems: ["'OR' must be lowercase"],
    })
  })

  it("reads an envelope failure with isError", () => {
    const outcome = readMcpToolResult({
      isError: true,
      text: json({ success: false, error: "Not found", status_code: 404 }),
    })
    assert.deepEqual(outcome, {
      kind: "failed",
      shape: "envelope",
      message: "Not found",
      code: null,
      statusCode: 404,
      problems: [],
    })
  })

  it("reads an envelope soft failure (isError false)", () => {
    const outcome = readMcpToolResult({
      isError: false,
      text: json({ success: false, error: "Product not found: x", _debug: {} }),
    })
    assert.equal(outcome.kind, "failed")
    if (outcome.kind !== "failed") return
    assert.equal(outcome.shape, "envelope")
    assert.equal(outcome.message, "Product not found: x")
    assert.equal(outcome.code, null)
  })

  it("keeps a plain-text isError as a text failure (protocol-level refusal)", () => {
    const outcome = readMcpToolResult({ isError: true, text: "Input validation error: x" })
    assert.deepEqual(outcome, {
      kind: "failed",
      shape: "text",
      message: "Input validation error: x",
      code: null,
      statusCode: null,
      problems: [],
    })
  })

  it("keeps the raw text as the message of a contract failure without error.message", () => {
    const text = json({ error: { code: "internal" } })
    const outcome = readMcpToolResult({ isError: true, text })
    assert.equal(outcome.kind, "failed")
    if (outcome.kind !== "failed") return
    assert.equal(outcome.shape, "contract")
    assert.equal(outcome.message, text)
    assert.equal(outcome.code, "internal")
  })

  it("names the missing message of an isError result without a text block", () => {
    const outcome = readMcpToolResult({ isError: true, text: undefined })
    assert.equal(outcome.kind, "failed")
    if (outcome.kind !== "failed") return
    assert.equal(outcome.shape, "text")
    assert.match(outcome.message, /without a message/)
  })

  it("never reads a root error object without isError as data (contract C1 violation)", () => {
    const outcome = readMcpToolResult({
      isError: false,
      text: json({ error: { message: "boom", code: "internal" } }),
    })
    assert.equal(outcome.kind, "failed")
    if (outcome.kind !== "failed") return
    assert.equal(outcome.shape, "contract")
    assert.equal(outcome.message, "boom")
  })
})
