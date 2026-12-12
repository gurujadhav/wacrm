<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

## Heatmap (code index)

This repo has a code index in `docs/heatmap/`: `README.md` for people and `graph.json` for AI tools.

Rules:
- Read `docs/heatmap/README.md` (or `docs/heatmap/graph.json`) before you start work in this repo, to find the files, routes, tables and links to other repos you need.
- When you add, change, rename or remove a function, API route, page, database table, env var, event or call to another repo, update both `docs/heatmap/README.md` and `docs/heatmap/graph.json` in the same commit, and update the indexed commit line at the top of the README.
- Keep env vars as names only. Never write secrets, keys, tokens, passwords or connection strings into the heatmap.
