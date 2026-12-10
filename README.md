# AI-Flow plugin for Claude Code

Generate and iterate [AI-Flow](https://github.com/AdrianoPistoia/AI-Flow) diagrams (`*.flow.json`) from Claude Code. Open the result in the AI-Flow web/mobile app, edit it by hand, and keep iterating with Claude.

## Install

```text
/plugin marketplace add AdrianoPistoia/ai-flow-claude-plugin
/plugin install ai-flow@ai-flow
```

Requires Node.js 18+ (the bundled MCP server has no dependencies).

## Use

```text
/flow Architecture of the login with OAuth, API and database
/flow Draw the architecture of this repo
/flow Add a message queue between the API and the worker in login.flow.json
```

1. Claude creates `<name>.flow.json` in your project.
2. In AI-Flow click **Load Flow (JSON)** and pick the file.
3. Edit by hand if you want, then **Save Flow (JSON)** over the same file.
4. Ask Claude for more changes. It reads the file first and respects your layout.

## What is installed

Only the contents of [`plugin/`](plugin): the `ai-flow` skill, the `/flow` command and a local MCP server (`flow_create`, `flow_read`, `flow_add_node`, `flow_connect`, `flow_update_node`, `flow_remove`, `flow_layout`, `flow_validate`, `flow_icons`). It reads and writes only the `*.flow.json` paths Claude passes to it and makes no network requests.

## Development

```bash
node plugin/mcp/test.js          # smoke test of the MCP server
claude plugin validate plugin
```

`plugin/mcp/icons.json` mirrors the icons supported by the app (`iconComponents` in `frontend/src/CustomNode.tsx`); refresh it when the app adds icons.

## License

MIT
