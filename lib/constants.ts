// lib/constants.ts
// Cross-cutting string/number constants for the OpenAIRE Literature Research app.
// Rule: no magic numbers in routes, services, or components — import from here.
// See playbook/constants.md.

// ---------------------------------------------------------------------------
// Routes — single source of truth for in-app navigation paths.
// Locale prefix is handled by next-intl's <Link>; these are locale-agnostic.
// ---------------------------------------------------------------------------

export const ROUTES = {
  projects: "/projects",
  corpus: (projectId: string) => `/projects/${projectId}/corpus`,
  ingest: (projectId: string) => `/projects/${projectId}/ingest`,
  research: (projectId: string) => `/projects/${projectId}/research`,
  notebook: (projectId: string) => `/projects/${projectId}/research/notebook`,
  adminUsage: "/admin/usage",
  signIn: "/sign-in",
  signUp: "/sign-up",
} as const

/**
 * The three workspace steps, in order. The header step-nav and any progress
 * affordance derive their sequence from this list. `key` matches the route
 * segment and the `nav.*` i18n key.
 */
export const WORKSPACE_STEPS = ["corpus", "ingest", "research"] as const
export type WorkspaceStep = (typeof WORKSPACE_STEPS)[number]

// ---------------------------------------------------------------------------
// Authentication — Alien Auth (Authentik) SSO.
// ---------------------------------------------------------------------------

/**
 * Better Auth genericOAuth provider id for Alien Auth (Authentik). Shared
 * verbatim with the alien-agents demo so the OAuth callback path
 * (`/api/auth/oauth2/callback/authentik`) matches the redirect URI registered
 * on the shared Authentik application. Used server-side (lib/auth.ts) and
 * client-side (the sign-in button).
 */
export const OAUTH_PROVIDER_ID = "authentik"

// ---------------------------------------------------------------------------
// Layout geometry — prototype proportions (OpenAIRE Literature Research.dc.html).
// Kept here so no screen hard-codes a magic width/ratio in JSX.
// ---------------------------------------------------------------------------

/** Sessions / picker rail width (prototype: 262px aside). */
export const SESSIONS_RAIL_WIDTH = "16.375rem" // 262px
/** Chat / workspace split on Step 1 — chat 40%, comprehension 60%. */
export const CHAT_WORKSPACE_SPLIT = "40% 60%"
/** Document-detail / citation source side panel width (prototype: 380px). */
export const SIDE_PANEL_WIDTH = "23.75rem" // 380px
/** Research chat / reader split on Step 3 — chat 40%, reader 60% (prototype). */
export const RESEARCH_CHAT_SPLIT = "40% 60%"

// ---------------------------------------------------------------------------
// RAG cluster — the data-cluster the corpus is indexed into. Single-cluster
// for now; shown in the research workspace sub-header beside the doc count.
// (Prototype label: "cluster-oa-rag-01 · N docs".)
// ---------------------------------------------------------------------------

export const RAG_CLUSTER_ID = "cluster-oa-rag-01"

// ---------------------------------------------------------------------------
// Facet bar colors — the 7-hue dataset palette as CSS custom properties.
// Used by the corpus comprehension panel to color-code research-product types
// and distribution bars. Mapping mirrors the design prototype
// (OpenAIRE Literature Research.dc.html: articles indigo, preprints cyan,
// datasets pink, reviews green, software yellow, books orange).
// ---------------------------------------------------------------------------

export const DATASET_COLOR_CYCLE = [
  "var(--dataset-1)",
  "var(--dataset-2)",
  "var(--dataset-3)",
  "var(--dataset-4)",
  "var(--dataset-5)",
  "var(--dataset-6)",
  "var(--dataset-7)",
] as const

/** Fixed type → dataset hue mapping from the prototype. Keys are the
 * `instanceType`-derived display types (lib/mcp/vocab.ts), lowercased. */
export const TYPE_DATASET_COLOR: Record<string, string> = {
  article: "var(--dataset-2)",
  preprint: "var(--dataset-3)",
  dataset: "var(--dataset-1)",
  review: "var(--dataset-4)",
  software: "var(--dataset-7)",
  book: "var(--dataset-6)",
  other: "var(--dataset-5)",
}

/**
 * Number of documents per page in a CorpusSnapshot.
 * Also used as the initial sample size when no pagination cursor is provided.
 * Applies to both the slice-1 "first 25" preview and the slice-2 paginated
 * list (cursor-based pagination uses the same page size).
 */
export const CORPUS_SAMPLE_SIZE = 25

/**
 * Maximum ids echoed back in a remove-by-filter DRY RUN preview. The full
 * `matched` count is always reported; this only caps the illustrative sample so
 * a 800-document match does not flood the agent's context. The commit path uses
 * the full matched set regardless — this is a presentation cap, not a limit on
 * what gets removed.
 */
export const CORPUS_REMOVE_PREVIEW_LIMIT = 50

/**
 * Max length of the `reason` note on a corpus mutation (add / remove /
 * remove-by-filter). Stored verbatim as the CorpusVersion `note` (an unbounded
 * text column), so this bound exists only to keep the note a note — not to
 * gate the operation. Generous headroom over the brief note the prompt asks
 * for, while still rejecting a pasted essay. See lib/agent/tools/corpus.ts and
 * the corpus system prompt.
 */
export const CORPUS_REASON_MAX_LEN = 1_000

/**
 * The seq assigned to the first (empty) CorpusVersion created by
 * ProjectService.create(). Invariant 1: every project always has a head.
 */
export const PROJECTS_INITIAL_VERSION_SEQ = 1

// ---------------------------------------------------------------------------
// Chat streaming presentation
// ---------------------------------------------------------------------------

/**
 * Cadence (ms) of the client-side reveal that smooths chunky model deltas into
 * a steady word-by-word "typewriter" cadence — mirrors the @alien/chat-sdk
 * smoother default (25ms / word). See components/layouts/corpus/streaming-markdown.tsx.
 */
export const CHAT_STREAM_REVEAL_MS = 25

/**
 * MCP protocol version sent in the `initialize` handshake. The OpenAIRE MCP
 * (mcp-base) runs *stateless*: `initialize` returns no `Mcp-Session-Id` and
 * each request is self-contained, so the session header is optional and must
 * not be required. The handshake is still performed for forward-compat with a
 * stateful server (it echoes a session id if one is returned). See
 * lib/mcp/session.ts.
 */
export const MCP_PROTOCOL_VERSION = "2025-06-18"

/** clientInfo sent in the MCP `initialize` handshake. */
export const MCP_CLIENT_NAME = "openaire-corpus-research"
export const MCP_CLIENT_VERSION = "0.1.0"

/** Prefix of a data line in an MCP streamable-HTTP (SSE) response. */
export const MCP_SSE_DATA_PREFIX = "data: "

/** Characters of an upstream error body kept in an McpError message. */
export const MCP_ERROR_BODY_PREVIEW_CHARS = 200

/** The mcp-openaire tool that dereferences one research product by DOI or id. */
export const OPENAIRE_PRODUCT_DETAILS_TOOL = "openaire_get_research_product_details"

/**
 * Wire strings of an MCP tool result body, read by lib/mcp/tool-result.ts.
 * `success`/`data` belong to the old envelope; `error`, `message`, `code`,
 * `problems` to the contract failure body; `status_code`, `problems` and
 * `notices` appear in both. `wrappedResult` is the single key FastMCP puts in
 * structuredContent when it wraps a text result (`{ result: "<json string>" }`).
 */
export const MCP_RESULT_KEY = {
  success: "success",
  data: "data",
  error: "error",
  message: "message",
  code: "code",
  statusCode: "status_code",
  problems: "problems",
  notices: "notices",
  wrappedResult: "result",
} as const

/** `error.code` values of a contract failure that change how a caller reacts. */
export const MCP_ERROR_CODE = {
  notFound: "not_found",
  invalidArgument: "invalid_argument",
  permissionDenied: "permission_denied",
} as const

/**
 * `text_source` of a contract `openaire_get_research_product_details` result:
 * `description` when `text` is the record's own prose, `card` when the MCP built
 * a plain-text field card because the record has none. A card is never an abstract.
 */
export const OPENAIRE_TEXT_SOURCE = {
  description: "description",
  card: "card",
} as const

/** Total call attempts (1 initial + N-1 retries) per MCP request. */
export const OPENAIRE_MCP_RETRY_ATTEMPTS = 3

/** Base retry delay in ms (before jitter). Doubles on each attempt. */
export const OPENAIRE_MCP_RETRY_BASE_MS = 500

/** Maximum retry delay cap in ms (before jitter). */
export const OPENAIRE_MCP_RETRY_CAP_MS = 8_000

/**
 * Per-attempt wall-clock ceiling for a single MCP HTTP call (handshake or
 * tools/call). Bounds every MCP `await` so a stalled transport cannot hang the
 * agent turn indefinitely (CLAUDE_ERROR_PATTERNS §14). Applied per retry
 * attempt, combined with the caller's turn AbortSignal.
 */
export const OPENAIRE_MCP_TIMEOUT_MS = 30_000

// ---------------------------------------------------------------------------
// Data-cluster MCP (real RAG) — see lib/cluster/datacluster-mcp-client.ts
// Same Streamable-HTTP / JSON-RPC contract as the OpenAIRE MCP (shared session
// + retry helpers in lib/mcp/), so the protocol/client constants above are
// reused; only the retry/timeout tuning is restated for clarity.
// ---------------------------------------------------------------------------

/** Total call attempts (1 initial + N-1 retries) per data-cluster MCP request. */
export const DATACLUSTER_MCP_RETRY_ATTEMPTS = 3

/** Base retry delay in ms (before jitter). Doubles on each attempt. */
export const DATACLUSTER_MCP_RETRY_BASE_MS = 500

/** Maximum retry delay cap in ms (before jitter). */
export const DATACLUSTER_MCP_RETRY_CAP_MS = 8_000

/**
 * Per-attempt wall-clock ceiling for a single data-cluster MCP HTTP call.
 * Bounds every await so a stalled transport cannot hang the research turn
 * (CLAUDE_ERROR_PATTERNS §14). Vector search is typically < 100ms server-side.
 */
export const DATACLUSTER_MCP_TIMEOUT_MS = 30_000

/** Slug prefix of a project's data-cluster dataset: `openaire-<projectId>`. */
export const DATACLUSTER_DATASET_SLUG_PREFIX = "openaire-"

/** Page size used when listing datasets to resolve a project's dataset id. */
export const DATACLUSTER_LIST_PAGE_SIZE = 100

/** Default number of passages requested per RAG query when the agent omits k. */
export const RAG_DEFAULT_K = 12

// ---------------------------------------------------------------------------
// Background document metadata resolution (the Document table is the queue)
// ---------------------------------------------------------------------------

/**
 * How many times the resolver retries a single id before flipping it to
 * `failed`. A transient MCP outage increments the attempt count but leaves the
 * row `pending` until this ceiling is reached, so it is retried on the next
 * kick / boot resume.
 */
export const RESOLVE_MAX_ATTEMPTS = 5

/** Ids resolved per drainer batch (one MCP fan-out). */
export const RESOLVE_BATCH_SIZE = 30

/**
 * Safety bound on the drain loop: at most this many batches per drain run, so a
 * single invocation can never spin unboundedly (CLAUDE_ERROR_PATTERNS §14).
 * Anything still pending after this is picked up by the next kick / boot.
 */
export const RESOLVE_DRAIN_MAX_BATCHES = 50

/**
 * Cadence of the background resolve sweep. `corpus_add` kicks a drain and boot
 * resumes one, but a transient OpenAIRE outage leaves rows `pending` with no
 * further trigger — they would never recover without a new add or a restart.
 * This periodic sweep re-drains any project with pending stubs so resolution is
 * self-healing. Each pass increments resolveAttempts, so a genuinely-
 * unresolvable id still terminates at RESOLVE_MAX_ATTEMPTS. 3 min: prompt
 * recovery without hammering the Graph API.
 */
export const RESOLVE_SWEEP_INTERVAL_MS = 3 * 60 * 1_000

/**
 * Max in-flight MCP calls when resolving a batch of ids. The hosted
 * mcp-openaire fronts the public Graph API (rate-limited per IP); kept gentle.
 */
export const OPENAIRE_RESOLVE_CONCURRENCY = 4

/**
 * How often the comprehension panel re-fetches the corpus snapshot while
 * documents are still resolving in the background, so newly-resolved titles /
 * facets appear without a manual refresh. Polling stops once pendingCount is 0.
 */
export const CORPUS_RESOLVE_POLL_MS = 4_000

// ---------------------------------------------------------------------------
// Agent runtime
// ---------------------------------------------------------------------------

/** Claude model id used for both the corpus and research agent loops.
 * A bare Claude id is auto-namespaced to `anthropic/claude-sonnet-4-6` under the
 * OpenRouter provider (@alien/chat-sdk), so this constant serves both providers. */
export const AGENT_MODEL = "claude-sonnet-4-6"

/** App-attribution name sent to OpenRouter as the `X-Title` header (shown on the
 * OpenRouter dashboard). Only used when AGENT_PROVIDER=openrouter; ignored under
 * the direct-Anthropic provider. The companion `HTTP-Referer` (site URL) is
 * derived from `env.APP_URL` in the chat handler — it is NOT a constant here
 * because constants.ts is client-safe and must never import the server-only env. */
export const OPENROUTER_APP_NAME = "Alien × OpenAIRE"

/**
 * The curated allow-list of models the UI selector may pick from — ONLY meaningful
 * under AGENT_PROVIDER=openrouter (the selector is hidden under the anthropic
 * provider). An explicit allow-list, not free text, so a tester can never route
 * to an arbitrary / mistyped model (uncontrolled spend, hard 4xx). Every `id` is
 * an OpenRouter `vendor/model` slug verified live against the gateway's model
 * list. `labelKey` is an i18n key under the `models` namespace (NOT the raw id —
 * ids carry dots/slashes that collide with next-intl's key nesting); the display
 * name lives in messages/{en,fr}.json. The first entry is the default.
 *
 * DATA-RETENTION GUARDRAIL: this deployment's OpenRouter account enforces
 * zero-data-retention (ZDR) routing. Only models with at least one ZDR-capable
 * endpoint may appear here — otherwise OpenRouter 404s the turn ("No endpoints
 * found matching your data policy (Zero data retention)") and the user sees a
 * dead model. Verified live (2026-08-03, same account as bnf):
 * `mistralai/mistral-medium-3-5` (only provider: Mistral) and `qwen/qwen3.7-max`
 * (only provider: Alibaba) have NO ZDR endpoint, so both were removed. Re-check
 * ZDR availability before adding any new model.
 */
export const AGENT_AVAILABLE_MODELS = [
  { id: "z-ai/glm-5.2", labelKey: "glm52" },
  { id: "anthropic/claude-sonnet-4.6", labelKey: "claudeSonnet46" },
  { id: "google/gemini-3.5-flash", labelKey: "gemini35Flash" },
  { id: "deepseek/deepseek-v4-pro", labelKey: "deepseekV4Pro" },
] as const

export type AgentModelId = (typeof AGENT_AVAILABLE_MODELS)[number]["id"]

/** Which gateway drives the agent — mirrors the `AGENT_PROVIDER` env enum, but
 * declared here (client-safe) so client components can be typed by it without
 * importing the server-only `env`. The page reads `env.AGENT_PROVIDER` and
 * passes it down as a prop. */
export type AgentProvider = "anthropic" | "openrouter"

/** Default selected model under the openrouter provider — the first allow-list
 * entry. The set of valid ids is AGENT_AVAILABLE_MODELS; this is the one
 * pre-selected when a session starts, and the model selector stays collapsed to
 * a bare icon while it is in effect. Distinct from AGENT_MODEL (the bare
 * `claude-sonnet-4-6` the direct-Anthropic path uses): here the id is already
 * vendor-namespaced for the gateway. */
export const AGENT_DEFAULT_MODEL: AgentModelId = AGENT_AVAILABLE_MODELS[0].id

/** Hard cap on tool-loop iterations per turn — a runaway-loop backstop, NOT a
 * working limit. Set well above any legitimate research/corpus turn (which
 * chains search → resolve → add → memory → note, realistically well under 20)
 * so normal work never trips it, while a stuck/looping agent still gets stopped
 * (CLAUDE_ERROR_PATTERNS §14: no unbounded loops). The chat-sdk default is 12;
 * passed to the runner as `maxToolTurns`. */
export const AGENT_MAX_ITERATIONS = 100

// ---------------------------------------------------------------------------
// Session auto-naming
// ---------------------------------------------------------------------------

/** Claude model used to name a session from its first user message. Haiku-class
 * because this is a cheap, one-shot summarization — not an agent loop. See
 * lib/agent/title.ts. */
export const SESSION_TITLE_MODEL = "claude-haiku-4-5"

/** Title a session opened from the rail's "+" is born with, until its first
 * message auto-names it. English-first, matching the default locale. */
export const DEFAULT_SESSION_TITLE = "New session"

/** Title the very first session of a project's scope is seeded with on first
 * render (SessionService.ensureDefaultForScope). */
export const FIRST_SESSION_TITLE = "First session"

/** The placeholder titles auto-naming is allowed to overwrite. A session whose
 * title is none of these has been named (by the user, or by a prior auto-title)
 * and is left untouched. */
export const AUTO_TITLE_PLACEHOLDERS: readonly string[] = [
  DEFAULT_SESSION_TITLE,
  FIRST_SESSION_TITLE,
]

// ---------------------------------------------------------------------------
// Reaper tuning
// ---------------------------------------------------------------------------

/** Maximum age (ms) of a running turn before the reaper aborts it.
 * 30 minutes: generous enough for a large corpus mutation MCP call but
 * short enough to catch runaway turns before they exhaust memory. */
export const TURN_REAP_TTL_MS = 30 * 60 * 1_000

/** How often the reaper runs its cycle (ms).
 * 5 minutes: frequent enough to catch orphaned DB rows promptly. */
export const REAPER_INTERVAL_MS = 5 * 60 * 1_000

// ---------------------------------------------------------------------------
// Corpus live-refresh
// ---------------------------------------------------------------------------

/**
 * Debounce window (ms) before invalidating corpus queries after a
 * `corpus_event` arrives from the agent stream.
 * Prevents a rapid sequence of add/remove calls from triggering multiple
 * refetches — only the trailing edge fires.
 */
export const CORPUS_REFRESH_DEBOUNCE_MS = 500

// ---------------------------------------------------------------------------
// Workspace health indicator
// ---------------------------------------------------------------------------

/**
 * Sliding window (ms) the workspace health indicator aggregates tool-call
 * outcomes over. A lane is "green" with no failures in this window, "orange"
 * with a mix of successes and failures, "red" with failures and no success.
 * Five minutes balances responsiveness (a flare shows quickly) against
 * stability (a single blip clears on its own once successes resume).
 */
export const HEALTH_WINDOW_MS = 5 * 60 * 1_000

/** How often the header re-polls GET /api/health (ms). 30s keeps the dots
 *  near-real-time without hammering the DB — the query is a single indexed
 *  range scan over the last HEALTH_WINDOW_MS of tool calls. */
export const HEALTH_POLL_MS = 30 * 1_000

/**
 * Timeout (ms) for a single connectivity probe — an MCP `initialize` handshake
 * against the OpenAIRE MCP / data-cluster MCP. Short so a dead server fails the
 * probe quickly rather than stalling the /api/health response. Tighter than the
 * full OPENAIRE_MCP_TIMEOUT_MS used for real tool calls — reachability is
 * binary and a healthy handshake returns in well under a second.
 */
export const HEALTH_PROBE_TIMEOUT_MS = 4_000

/**
 * Server-side cache TTL (ms) for the connectivity probe result. The header
 * polls every HEALTH_POLL_MS PER TAB; caching the probe just under that window
 * means many tabs / repeated polls share one handshake instead of each opening
 * a fresh MCP session. Reachability changes slowly, so a ~20s staleness is fine.
 */
export const HEALTH_PROBE_TTL_MS = 20 * 1_000

// ---------------------------------------------------------------------------
// Ingest polling
// ---------------------------------------------------------------------------

/**
 * How often the client polls GET /api/ingest/:job_id while the job is in a
 * non-terminal state (queued | running). Stops automatically on done/failed/
 * canceled via TanStack Query's refetchInterval stop condition.
 * Prefer the SSE stream (/api/ingest/:job_id/stream) for real-time progress;
 * polling is the fallback for environments where long-lived connections drop.
 */
export const INGEST_POLL_INTERVAL_MS = 2_000

/**
 * Maximum number of recent jobs to return from IngestQueries.listForProject
 * for the Ingest page job history panel.
 */
export const INGEST_RECENT_JOBS_LIMIT = 20

// ---------------------------------------------------------------------------
// External URL templates — OpenAIRE / DOI
// ---------------------------------------------------------------------------
// Single source of truth for all external record links.
// Never construct these URLs inline — always use the functions below.
// See playbook/citations.md § "External URLs — derived only".

/** DOI resolver link ("Open via DOI" — resolves at the publisher).
 *  `doi` is the bare form ("10.1038/nbt.2647"), never a URL. */
export function DOI_URL(doi: string): string {
  return `https://doi.org/${doi}`
}

/**
 * OpenAIRE Explore record page ("OpenAIRE record" — full record in the Graph).
 * Prefers the PID (DOI) search form, which Explore resolves for every product
 * type; falls back to the OpenAIRE-id form for DOI-less products.
 */
export function OPENAIRE_RECORD_URL(openaireId: string, doi?: string | null): string {
  if (doi) {
    return `https://explore.openaire.eu/search/publication?pid=${encodeURIComponent(doi)}`
  }
  return `https://explore.openaire.eu/search/publication?articleId=${encodeURIComponent(openaireId)}`
}
