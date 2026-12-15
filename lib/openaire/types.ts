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

export interface OaAuthor {
  name?: string | null
  orcid?: string | null
  affiliation?: string | null
}

export interface OaMetrics {
  influence?: number | null
  influence_class?: string | null
  popularity?: number | null
  popularity_class?: string | null
  impulse?: number | null
  impulse_class?: string | null
  citation_count?: number | null
  citation_class?: string | null
  downloads?: number | null
  views?: number | null
}

/** A single OpenAIRE research product (flattened shape, `abstract` = prose only). */
export interface OaResearchProduct {
  id: string // OpenAIRE id, bare (no "50|" prefix)
  type?: string | null // publication | dataset | software | other
  instance_type?: string | null // "Article" | "Preprint" | "Review" | …
  title?: string | null
  authors?: OaAuthor[] | null
  publication_date?: string | null // "YYYY-MM-DD"
  abstract?: string | null
  doi?: string | null // bare DOI, direct
  url?: string | null // best access URL (often the doi.org resolver)
  publisher?: string | null
  journal?: string | null // container / venue
  citations?: number | null // convenience mirror of metrics.citation_count
  open_access_color?: string | null // "gold" | "hybrid" | "bronze" | null
  is_green?: boolean | null
  is_in_diamond_journal?: boolean | null
  peer_reviewed?: boolean | null
  hosted_by?: string[] | null
  collected_from?: string[] | null
  subjects?: string[] | null
  metrics?: OaMetrics | null
  language?: string | { code?: string | null } | null
}

// ---------------------------------------------------------------------------
// Wire schemas
// ---------------------------------------------------------------------------
// Loose objects: `Document.rawMetadata` keeps the payload untouched for
// traceability, so fields the app does not read must survive the parse
// (`warnings`, `pid_mismatch`, `apc`, `explore_url`, …).

const oaAuthorSchema = z.looseObject({
  name: z.string().nullish(),
  orcid: z.string().nullish(),
  affiliation: z.string().nullish(),
})

const oaMetricsSchema = z.looseObject({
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
