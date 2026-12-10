'use strict';
// Core logic for AI-Flow *.flow.json files. Zero dependencies. Mirrors frontend/src/flowUtils.ts.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ICONS = new Set(require('./icons.json'));
const X_GAP = 300;
const Y_GAP = 150;
const DEFAULT_ICON = 'FaCog';

const uid = () => crypto.randomUUID();

function resolvePath(p) {
  if (typeof p !== 'string' || !p) throw new Error('"path" is required');
  const abs = path.resolve(process.cwd(), p);
  if (!abs.endsWith('.flow.json')) throw new Error('path must end with ".flow.json"');
  return abs;
}

function load(p) {
  const abs = resolvePath(p);
  let raw;
  try { raw = JSON.parse(fs.readFileSync(abs, 'utf8')); } catch (e) { throw new Error(`Cannot read ${abs}: ${e.message}`); }
  if (!raw || !Array.isArray(raw.nodes)) throw new Error('Invalid flow file: "nodes" must be an array');
  raw.edges = Array.isArray(raw.edges) ? raw.edges : [];
  return { abs, flow: raw };
}

function save(abs, flow) {
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify(flow, null, 2) + '\n');
}

function checkIcon(icon, warnings, label) {
  if (!icon) return DEFAULT_ICON;
  if (ICONS.has(icon) || icon.startsWith('http') || icon.startsWith('data:')) return icon;
  warnings.push(`Unknown icon "${icon}" on "${label}"; using ${DEFAULT_ICON}. Use flow_icons to list valid ones.`);
  return DEFAULT_ICON;
}

function findNode(flow, ref) {
  const byId = flow.nodes.find(n => n.id === ref);
  if (byId) return byId;
  const byLabel = flow.nodes.filter(n => n.data && n.data.label === ref);
  if (byLabel.length === 1) return byLabel[0];
  if (byLabel.length > 1) throw new Error(`Label "${ref}" is ambiguous (${byLabel.length} nodes); use the id`);
  throw new Error(`Node "${ref}" not found`);
}

function makeEdge(source, target, label) {
  return {
    id: `e${source}-${target}-${uid().slice(0, 8)}`,
    source, target, type: 'custom',
    data: { subNodes: label ? [{ id: uid(), label: String(label), progress: 50 }] : [] },
  };
}

// Picks handles from relative positions, same rule as the app's optimizeEdgeHandles.
function assignHandles(flow) {
  const map = new Map(flow.nodes.map(n => [n.id, n]));
  for (const e of flow.edges) {
    const s = map.get(e.source), t = map.get(e.target);
    if (!s || !t) continue;
    const dx = t.position.x - s.position.x, dy = t.position.y - s.position.y;
    if (Math.abs(dx) > Math.abs(dy)) {
      if (dx > 0) { e.sourceHandle = 'right-source'; e.targetHandle = 'left-target'; }
      else { e.sourceHandle = 'left-source'; e.targetHandle = 'right-target'; }
    } else if (dy > 0) { e.sourceHandle = 'bottom-source'; e.targetHandle = 'top-target'; }
    else { e.sourceHandle = 'top-source'; e.targetHandle = 'bottom-target'; }
  }
}

// Layered left-to-right layout. Cycles are tolerated (back edges ignored for layering).
function autoLayout(flow, { setTurns = false } = {}) {
  const ids = flow.nodes.map(n => n.id);
  const out = new Map(ids.map(i => [i, []]));
  const inc = new Map(ids.map(i => [i, []]));
  for (const e of flow.edges) if (out.has(e.source) && out.has(e.target) && e.source !== e.target) {
    out.get(e.source).push(e.target); inc.get(e.target).push(e.source);
  }
  // DFS to find back edges
  const state = new Map(); const back = new Set();
  const visit = (u) => {
    state.set(u, 1);
    for (const v of out.get(u)) {
      if (state.get(v) === 1) back.add(u + '\u0000' + v);
      else if (!state.get(v)) visit(v);
    }
    state.set(u, 2);
  };
  for (const i of ids) if (!state.get(i)) visit(i);

  const layer = new Map(); const memo = (u) => {
    if (layer.has(u)) return layer.get(u);
    layer.set(u, 0);
    let l = 0;
    for (const p of inc.get(u)) if (!back.has(p + '\u0000' + u)) l = Math.max(l, memo(p) + 1);
    layer.set(u, l); return l;
  };
  ids.forEach(memo);

  const layers = [];
  ids.forEach(i => { const l = layer.get(i); (layers[l] = layers[l] || []).push(i); });
  const y = new Map();
  layers.forEach((col, li) => {
    if (li > 0) col.sort((a, b) => bary(a) - bary(b));
    function bary(n) { const ps = inc.get(n).filter(p => y.has(p)); return ps.length ? ps.reduce((s, p) => s + y.get(p), 0) / ps.length : 0; }
    col.forEach((id, k) => y.set(id, 300 + (k - (col.length - 1) / 2) * Y_GAP));
  });
  const byId = new Map(flow.nodes.map(n => [n.id, n]));
  for (const id of ids) {
    const n = byId.get(id);
    n.position = { x: 100 + layer.get(id) * X_GAP, y: Math.round(y.get(id)) };
    if (setTurns) n.data.turn = layer.get(id) + 1;
  }
  assignHandles(flow);
}

function summarize(flow) {
  const label = id => (flow.nodes.find(n => n.id === id) || { data: { label: id } }).data.label;
  return {
    nodes: flow.nodes.map(n => ({ id: n.id, label: n.data.label, icon: n.data.icon, turn: n.data.turn, x: Math.round(n.position.x), y: Math.round(n.position.y) })),
    edges: flow.edges.map(e => ({ id: e.id, from: e.source, to: e.target, text: `${label(e.source)} -> ${label(e.target)}`, label: (e.data && e.data.subNodes && e.data.subNodes[0] && e.data.subNodes[0].label) || undefined })),
  };
}

function validate(flow) {
  const problems = [];
  const ids = new Set();
  flow.nodes.forEach((n, i) => {
    if (!n.id) problems.push(`node[${i}] has no id`);
    else if (ids.has(n.id)) problems.push(`duplicate node id "${n.id}"`);
    ids.add(n.id);
    if (!n.position || !Number.isFinite(n.position.x) || !Number.isFinite(n.position.y)) problems.push(`node "${n.id}" has an invalid position`);
    if (!n.data || typeof n.data.label !== 'string') problems.push(`node "${n.id}" has no label`);
    else if (n.data.icon && !ICONS.has(n.data.icon) && !/^(http|data:)/.test(n.data.icon)) problems.push(`node "${n.id}": icon "${n.data.icon}" is not in the catalog`);
  });
  const eids = new Set();
  flow.edges.forEach(e => {
    if (eids.has(e.id)) problems.push(`duplicate edge id "${e.id}"`);
    eids.add(e.id);
    if (!ids.has(e.source) || !ids.has(e.target)) problems.push(`edge "${e.id}" points to a missing node`);
  });
  const seen = new Map();
  flow.nodes.forEach(n => { const k = `${Math.round(n.position.x / 40)},${Math.round(n.position.y / 40)}`; if (seen.has(k)) problems.push(`nodes "${seen.get(k)}" and "${n.id}" overlap`); else seen.set(k, n.id); });
  return problems;
}

const tools = {
  flow_icons: {
    description: 'List the icon names the AI-Flow app can render. Always pick node icons from this list.',
    schema: { type: 'object', properties: {}, additionalProperties: false },
    run: () => ({ icons: [...ICONS] }),
  },
  flow_create: {
    description: 'Create a NEW *.flow.json file from a compact spec and auto-layout it left-to-right. Fails if the file already exists unless overwrite=true. Use flow_add_node/flow_connect to modify an existing file instead (they keep the user\'s manual layout).',
    schema: {
      type: 'object', required: ['path', 'nodes'],
      properties: {
        path: { type: 'string', description: 'Output file, must end with .flow.json' },
        nodes: { type: 'array', description: 'Nodes. 1-4 word labels.', items: { type: 'object', required: ['id', 'label'], properties: { id: { type: 'string' }, label: { type: 'string' }, icon: { type: 'string', description: 'From flow_icons' }, turn: { type: 'number', description: 'Presentation step; omit to derive from the layout column' } } } },
        edges: { type: 'array', items: { type: 'object', required: ['from', 'to'], properties: { from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string', description: 'Optional text shown on the connection' } } } },
        overwrite: { type: 'boolean' },
      },
    },
    run: (a) => {
      const abs = resolvePath(a.path);
      if (fs.existsSync(abs) && !a.overwrite) throw new Error(`${abs} already exists. Pass overwrite=true or edit it with the other tools.`);
      const warnings = []; const seen = new Set();
      const explicitTurns = new Set();
      const nodes = (a.nodes || []).map(n => {
        if (!n.id || seen.has(n.id)) throw new Error(`Node id missing or duplicated: "${n.id}"`);
        seen.add(n.id);
        if (Number.isFinite(n.turn)) explicitTurns.add(n.id);
        return { id: String(n.id), type: 'custom', position: { x: 0, y: 0 }, data: { label: String(n.label), icon: checkIcon(n.icon, warnings, n.label), turn: Number.isFinite(n.turn) ? n.turn : 0 } };
      });
      if (!nodes.length) throw new Error('At least one node is required');
      const edges = (a.edges || []).map(e => {
        if (!seen.has(e.from) || !seen.has(e.to)) throw new Error(`Edge ${e.from} -> ${e.to} references an unknown node id`);
        return makeEdge(e.from, e.to, e.label);
      });
      const flow = { nodes, edges, canvasSettings: { backgroundColor: '#ffffff', backgroundImage: '', backgroundSize: 'auto', backgroundRepeat: false, backgroundFixed: false } };
      autoLayout(flow);
      // derive turns from layer for nodes without an explicit turn
      const layerOf = n => Math.round((n.position.x - 100) / X_GAP) + 1;
      flow.nodes.forEach(n => { if (!explicitTurns.has(n.id)) n.data.turn = layerOf(n); });
      save(abs, flow);
      return { file: abs, ...summarize(flow), warnings };
    },
  },
  flow_read: {
    description: 'Read a *.flow.json and return a compact summary (ids, labels, icons, turns, positions, edges). Call this before editing a file the user may have changed by hand.',
    schema: { type: 'object', required: ['path'], properties: { path: { type: 'string' } } },
    run: (a) => { const { abs, flow } = load(a.path); return { file: abs, ...summarize(flow), problems: validate(flow) }; },
  },
  flow_add_node: {
    description: 'Add a node to an existing file WITHOUT moving existing nodes. If connect_from is given the node is placed to its right (below existing siblings). Optionally connect to/from other nodes (ids or exact labels).',
    schema: { type: 'object', required: ['path', 'label'], properties: { path: { type: 'string' }, id: { type: 'string' }, label: { type: 'string' }, icon: { type: 'string' }, turn: { type: 'number' }, connect_from: { type: 'string' }, connect_to: { type: 'string' }, edge_label: { type: 'string' } } },
    run: (a) => {
      const { abs, flow } = load(a.path); const warnings = [];
      if (a.id && flow.nodes.some(n => n.id === a.id)) throw new Error(`id "${a.id}" already exists`);
      const from = a.connect_from ? findNode(flow, a.connect_from) : null;
      const to = a.connect_to ? findNode(flow, a.connect_to) : null;
      let pos;
      if (from) {
        const sibs = flow.edges.filter(e => e.source === from.id).map(e => flow.nodes.find(n => n.id === e.target)).filter(Boolean);
        const x = from.position.x + X_GAP;
        const sameCol = sibs.filter(s => Math.abs(s.position.x - x) < 60);
        pos = { x, y: sameCol.length ? Math.max(...sameCol.map(s => s.position.y)) + Y_GAP : from.position.y };
      } else if (to) {
        pos = { x: to.position.x - X_GAP, y: to.position.y };
      } else {
        const maxX = flow.nodes.reduce((m, n) => Math.max(m, n.position.x), 0);
        pos = { x: flow.nodes.length ? maxX + X_GAP : 100, y: 300 };
      }
      const node = { id: a.id || uid(), type: 'custom', position: pos, data: { label: String(a.label), icon: checkIcon(a.icon, warnings, a.label), turn: Number.isFinite(a.turn) ? a.turn : (from ? (from.data.turn || 0) + 1 : 0) } };
      flow.nodes.push(node);
      if (from) flow.edges.push(makeEdge(from.id, node.id, a.edge_label));
      if (to) flow.edges.push(makeEdge(node.id, to.id, from ? undefined : a.edge_label));
      assignHandles(flow); save(abs, flow);
      return { added: node.id, ...summarize(flow), warnings };
    },
  },
  flow_connect: {
    description: 'Connect two existing nodes (ids or exact labels) with an optional connection label.',
    schema: { type: 'object', required: ['path', 'from', 'to'], properties: { path: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string' } } },
    run: (a) => {
      const { abs, flow } = load(a.path);
      const s = findNode(flow, a.from), t = findNode(flow, a.to);
      if (flow.edges.some(e => e.source === s.id && e.target === t.id)) throw new Error('Those nodes are already connected');
      flow.edges.push(makeEdge(s.id, t.id, a.label)); assignHandles(flow); save(abs, flow);
      return summarize(flow);
    },
  },
  flow_update_node: {
    description: 'Change label, icon and/or turn of an existing node (id or exact label). Position is untouched.',
    schema: { type: 'object', required: ['path', 'node'], properties: { path: { type: 'string' }, node: { type: 'string' }, label: { type: 'string' }, icon: { type: 'string' }, turn: { type: 'number' } } },
    run: (a) => {
      const { abs, flow } = load(a.path); const warnings = []; const n = findNode(flow, a.node);
      if (a.label !== undefined) n.data.label = String(a.label);
      if (a.icon !== undefined) n.data.icon = checkIcon(a.icon, warnings, n.data.label);
      if (Number.isFinite(a.turn)) n.data.turn = a.turn;
      save(abs, flow); return { ...summarize(flow), warnings };
    },
  },
  flow_remove: {
    description: 'Remove a node (and its connections) or a single connection. Give "node" (id/label) or "from"+"to".',
    schema: { type: 'object', required: ['path'], properties: { path: { type: 'string' }, node: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' } } },
    run: (a) => {
      const { abs, flow } = load(a.path);
      if (a.node) {
        const n = findNode(flow, a.node);
        flow.nodes = flow.nodes.filter(x => x.id !== n.id);
        flow.edges = flow.edges.filter(e => e.source !== n.id && e.target !== n.id);
      } else if (a.from && a.to) {
        const s = findNode(flow, a.from), t = findNode(flow, a.to); const before = flow.edges.length;
        flow.edges = flow.edges.filter(e => !(e.source === s.id && e.target === t.id));
        if (flow.edges.length === before) throw new Error('No such connection');
      } else throw new Error('Provide "node" or "from"+"to"');
      save(abs, flow); return summarize(flow);
    },
  },
  flow_layout: {
    description: 'Re-run the automatic left-to-right layout. DESTROYS manual positioning, so only call it when the user asks or the file was generated by you and untouched. set_turns=true also rewrites turns from the columns.',
    schema: { type: 'object', required: ['path'], properties: { path: { type: 'string' }, set_turns: { type: 'boolean' } } },
    run: (a) => { const { abs, flow } = load(a.path); autoLayout(flow, { setTurns: !!a.set_turns }); save(abs, flow); return summarize(flow); },
  },
  flow_validate: {
    description: 'Check a flow file for problems (missing nodes in edges, duplicate ids, unknown icons, overlapping nodes).',
    schema: { type: 'object', required: ['path'], properties: { path: { type: 'string' } } },
    run: (a) => { const { flow } = load(a.path); const problems = validate(flow); return { ok: problems.length === 0, problems }; },
  },
};

module.exports = { tools, autoLayout, validate, load, ICONS };
