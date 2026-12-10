---
name: ai-flow
description: Create and edit AI-Flow diagrams (*.flow.json): architecture/process flowcharts that the user opens in the AI-Flow app, edits by hand and presents step by step. Use when the user asks to draw, diagram, map or modify a flow, architecture or process, or mentions .flow.json / AI-Flow.
---

# AI-Flow diagrams

You manage `*.flow.json` files through the `ai-flow` MCP tools. The user opens them in the AI-Flow app (**Load Flow (JSON)**), may move/edit things by hand, saves again, and comes back to you to iterate.

## Tools
`flow_create`, `flow_read`, `flow_add_node`, `flow_connect`, `flow_update_node`, `flow_remove`, `flow_layout`, `flow_validate`, `flow_icons`.
Never hand-write the JSON: the tools produce the exact format (handles, ids, canvas settings) the app expects.

## New diagram
1. If the request is about a codebase, explore it first (entry points, services, data stores, external APIs). Draw what exists, not what you imagine.
2. Design 5-15 nodes. Labels of 1-4 words. One node per real component/step.
3. Call `flow_icons` once, then pick icons from that list only (e.g. `FaUser`, `FaServer`, `FaDatabase`, `FaCloud`, `FaLock`, `FaGlobe`, `FaMobileAlt`, `FaCog`).
4. `flow_create` with `path` = `<kebab-name>.flow.json` in the project (ask where only if there is no obvious place). Use short stable ids (`api`, `db`). Put short text on connections via `label` only when it adds meaning (protocol, event, "yes/no").
5. `turn` is the presentation order: steps with the same number light up together. Leave it unset and the layout column is used; set it explicitly when the narrative order differs from the layout.
6. `flow_validate`, then tell the user the file path and to open it with **Load Flow (JSON)**.

## Iterating on an existing diagram
- ALWAYS `flow_read` first: the user may have moved or renamed things by hand. Respect their layout.
- Make the smallest change: `flow_add_node` (it places the node next to its parent without moving anything), `flow_connect`, `flow_update_node`, `flow_remove`.
- Do NOT call `flow_layout` unless the user asks to re-organize: it throws away manual positioning.
- Reference nodes by id; exact labels also work but fail if ambiguous.
- If the user says they edited the diagram by hand, remind them to save it (**Save Flow (JSON)**) over the file before you edit, otherwise your changes start from the old version.
- After editing, `flow_validate` and summarize what changed in 1-3 lines. Remind them to reload the file in the app.

## Conventions
- Direction is left to right. Parallel branches stack vertically.
- Do not invent components to fill space. Fewer, accurate nodes beat a busy diagram.
- Files are plain JSON; keep them in version control next to the code they describe.
