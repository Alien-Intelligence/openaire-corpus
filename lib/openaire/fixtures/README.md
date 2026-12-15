# mcp-openaire result fixtures (SDS-1244)

Each file is the JSON-RPC `result` of one `tools/call` (`content`, `structuredContent`, `isError`, `_meta`).

- `envelope/`: **captured from prod** (`openaire.mcp.alien.club`, mcp-openaire 0.3.4, 2026-12-15) with
  `openaire_get_research_product_details`. `get_research_product_details.json` is DOI
  `10.1038/s41586-021-03819-2`; `.unknown.json` is an unknown DOI, which prod answers as a soft failure
  (`isError: false`, `{"success": false, "error": ...}`).
- `contract/`: **synthetic**, built from the frozen shapes of plan 07 section 4.1 (root object, `text`,
  required `text_source`; failures as `isError` + `{"error": {"message", "code"?, "status_code"?}}`) on top of
  the prod record above. mcp-openaire has not shipped the contract yet. Before its prod promotion each file
  is compared with a live capture from the alpha host (plan 02 section 3 step 3).
