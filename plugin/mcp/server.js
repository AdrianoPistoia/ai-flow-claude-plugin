#!/usr/bin/env node
'use strict';
// Minimal MCP server over stdio (newline-delimited JSON-RPC 2.0). No dependencies.
const readline = require('readline');
const { tools } = require('./flow-core');

const PROTOCOL = '2025-06-18';
const send = (msg) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...msg }) + '\n');

function handle(req) {
  const { id, method, params } = req;
  if (id === undefined) return; // notification (e.g. notifications/initialized)
  switch (method) {
    case 'initialize':
      return send({ id, result: { protocolVersion: params && params.protocolVersion || PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: 'ai-flow', version: '0.1.0' } } });
    case 'ping':
      return send({ id, result: {} });
    case 'tools/list':
      return send({ id, result: { tools: Object.entries(tools).map(([name, t]) => ({ name, description: t.description, inputSchema: t.schema })) } });
    case 'tools/call': {
      const tool = tools[params && params.name];
      if (!tool) return send({ id, error: { code: -32602, message: `Unknown tool: ${params && params.name}` } });
      try {
        const out = tool.run(params.arguments || {});
        return send({ id, result: { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] } });
      } catch (e) {
        return send({ id, result: { isError: true, content: [{ type: 'text', text: e.message }] } });
      }
    }
    default:
      return send({ id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch { return send({ id: null, error: { code: -32700, message: 'Parse error' } }); }
  try { handle(req); } catch (e) { send({ id: req.id, error: { code: -32603, message: e.message } }); }
});
