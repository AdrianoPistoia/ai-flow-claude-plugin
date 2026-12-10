'use strict';
// End-to-end smoke test: node plugin/mcp/test.js
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiflow-'));
const p = spawn('node', [path.join(__dirname, 'server.js')], { cwd: dir });
let buf = '';
p.stdout.on('data', d => { buf += d; });

const call = (name, args) => ({ method: 'tools/call', params: { name, arguments: args } });
const calls = [
  { method: 'initialize', params: { protocolVersion: '2025-06-18' } },
  { method: 'tools/list' },
  call('flow_create', {
    path: 'login.flow.json',
    nodes: [{ id: 'u', label: 'User', icon: 'FaUser' }, { id: 'api', label: 'API', icon: 'FaServer' }, { id: 'db', label: 'Database', icon: 'FaDatabase' }, { id: 'cache', label: 'Cache', icon: 'Nope' }],
    edges: [{ from: 'u', to: 'api', label: 'login' }, { from: 'api', to: 'db' }, { from: 'api', to: 'cache' }],
  }),
  call('flow_add_node', { path: 'login.flow.json', label: 'Queue', icon: 'FaCloud', connect_from: 'API' }),
  call('flow_validate', { path: 'login.flow.json' }),
  call('flow_connect', { path: 'login.flow.json', from: 'Missing', to: 'API' }),
  call('flow_create', { path: 'login.flow.json', nodes: [{ id: 'x', label: 'X' }] }),
];
calls.forEach((c, i) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: i + 1, ...c }) + '\n'));

setTimeout(() => {
  p.kill();
  const L = buf.trim().split('\n').map(JSON.parse);
  const text = i => L[i].result.content[0].text;
  assert.strictEqual(L[1].result.tools.length, 9, 'tool count');
  const created = JSON.parse(text(2));
  assert.strictEqual(created.warnings.length, 1, 'unknown icon warns');
  assert.ok(text(3).includes('"added"'), 'add_node');
  assert.deepStrictEqual(JSON.parse(text(4)), { ok: true, problems: [] }, 'validate');
  assert.strictEqual(L[5].result.isError, true, 'unknown node errors');
  assert.strictEqual(L[6].result.isError, true, 'no silent overwrite');
  const flow = JSON.parse(fs.readFileSync(path.join(dir, 'login.flow.json'), 'utf8'));
  const x = Object.fromEntries(flow.nodes.map(n => [n.data.label, n.position.x]));
  assert.ok(x.User < x.API && x.API < x.Database && x.Database === x.Cache, 'left-to-right layers');
  assert.ok(flow.edges.every(e => e.sourceHandle && e.targetHandle), 'handles set');
  console.log('OK', flow.nodes.map(n => `${n.data.label}@${n.position.x},${n.position.y}#${n.data.turn}`).join(' '));
  fs.rmSync(dir, { recursive: true });
}, 800);
