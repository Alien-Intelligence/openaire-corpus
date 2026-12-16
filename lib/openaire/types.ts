// lib/openaire/types.ts
// Typed subset of the hosted mcp-openaire research-product shape, as returned by
// `openaire_get_research_product_details`. This deployment (openaire.mcp.alien.club)
// returns a FLATTENED, snake_case projection of the OpenAIRE Graph — verified
// live 2026-07-16 — not the raw Graph v2 shape.
//
// The server answers in one of two wire shapes (SDS-1244): the old envelope
// `{ success, data: <product> }` (`abstract` = the record's prose) and the
// contract object (the product at the root; `text` = the record's prose OR a
// plain-text field card, told apart by the required `text_source`). The two
// zod schemas below hold each shape to its own fields; the client maps both to
// the internal `OaResearchProduct`, whose `abstract` is the record's prose only.

import { z } from "zod"

import { OPENAIRE_TEXT_SOURCE } from "@/lib/constants"

// ---------------------------------------------------------------------------
// Wire schemas
// ---------------------------------------------------------------------------
// Loose objects: `Document.rawMetadata` keeps the payload untouched for
// traceability, so fields the app does not read must survive the parse
// (`warnings`, `pid_mismatch`, `apc`, `explore_url`, …).

export const oaAuthorSchema = z.looseObject({
  name: z.string().nullish(),
  orcid: z.string().nullish(),
  affiliation: z.string().nullish(),
})

export const oaMetricsSchema = z.looseObject({
  influence: z.number().nullish(),
  influence_class: z.string().nullish(),
  popularity: z.number().nullish(),
  popularity_class: z.string().nullish(),
  impulse: z.number().nullish(),
  impulse_class: z.string().nullish(),
  citation_count: z.number().nullish(),
  citation_class: z.string().nullish(),
  downloads: z.number().nullish(),
  views: z.number().nullish(),
})

export type OaAuthor = z.infer<typeof oaAuthorSchema>
export type OaMetrics = z.infer<typeof oaMetricsSchema>

/** Fields both wire shapes carry under the same name. */
const oaProductCommon = {
  id: z.string().min(1),
  type: z.string().nullish(),
  instance_type: z.string().nullish(),
  title: z.string().nullish(),
  authors: z.array(oaAuthorSchema).nullish(),
  publication_date: z.string().nullish(),
  doi: z.string().nullish(),
  url: z.string().nullish(),
  publisher: z.string().nullish(),
  journal: z.string().nullish(),
  citations: z.number().nullish(),
  open_access_color: z.string().nullish(),
  is_green: z.boolean().nullish(),
  is_in_diamond_journal: z.boolean().nullish(),
  peer_reviewed: z.boolean().nullish(),
  hosted_by: z.array(z.string()).nullish(),
  collected_from: z.array(z.string()).nullish(),
  subjects: z.array(z.string()).nullish(),
  metrics: oaMetricsSchema.nullish(),
  language: z.union([z.string(), z.looseObject({ code: z.string().nullish() })]).nullish(),
}

/** Old envelope: `data` of `{ success: true, data }`; the prose is `abstract`. */
export const oaProductEnvelopeSchema = z.looseObject({
  ...oaProductCommon,
  abstract: z.string().nullish(),
})

export type OaProductEnvelope = z.infer<typeof oaProductEnvelopeSchema>

/**
 * The internal research product: the envelope's flattened shape, `abstract` = the
 * record's prose only. A contract record maps onto it (`text` becomes `abstract`
 * only when `text_source` is `description`).
 */
export type OaResearchProduct = OaProductEnvelope

/**
 * Contract `ProductRecord` (mcp-openaire plan 07 §4): the prose moved to `text`,
 * and `text_source` says whether `text` is that prose or a field card. The marker
 * is required: a record without it fails here, it is never guessed.
 */
export const oaProductRecordSchema = z.looseObject({
  ...oaProductCommon,
  text: z.string(),
  text_source: z.enum([OPENAIRE_TEXT_SOURCE.description, OPENAIRE_TEXT_SOURCE.card]),
})

export type OaProductRecord = z.infer<typeof oaProductRecordSchema>
