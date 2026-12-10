// Workflow Builder: node graphs the viewer draws on a canvas. Nodes are agents
// (from Agent Builder), the platform's research models and applications, the
// chemistry steps of workflowEngine, MCP servers and a few logic/data nodes.
// Graphs are kept in this browser's localStorage and exported as JSON; the
// builder checks and orders a graph but does not execute agents or models.
import {useEffect,useState} from 'react';
import {STEP_LABELS} from '../science/js/workflowEngine.js';
import {researchModels} from '../science/js/modelCatalog.js';
import {applications} from './applicationCatalog.js';

export const FLOW_FORMAT = 'hu-lab.flow';
export const FLOW_VERSION = 1;
const KEY = 'hu-flows';
const EVENT = 'hu-flows-change';

// Palette, in the order it is shown. `outs` are the node's output handles; a
// node without `in` has no input handle. Labels are message keys.
export const NODE_TYPES = {
  start: {label: 'Start', icon: 'PlayerPlay', tone: 'green', group: null, outs: ['out']},
  agent: {label: 'Agent', icon: 'Robot', tone: 'blue', group: 'Core', in: true, outs: ['out'], data: {label: 'My agent', agentId: ''}},
  classify: {label: 'Classify', icon: 'ListDetails', tone: 'amber', group: 'Core', in: true, data: {label: 'Classify', categories: ['Small molecule', 'Protein']}},
  end: {label: 'End', icon: 'Square', tone: 'green', group: 'Core', in: true, outs: [], data: {label: 'End', output: ''}},
  note: {label: 'Note', icon: 'Note', tone: 'grey', group: 'Core', outs: [], data: {text: ''}},
  model: {label: 'Research model', icon: 'Cube', tone: 'yellow', group: 'Tools', in: true, outs: ['out'], data: {ref: ''}},
  app: {label: 'Application', icon: 'LayoutGrid', tone: 'yellow', group: 'Tools', in: true, outs: ['out'], data: {ref: ''}},
  step: {label: 'Chemistry step', icon: 'Flask', tone: 'yellow', group: 'Tools', in: true, outs: ['out'], data: {kind: 'filter'}},
  mcp: {label: 'MCP', icon: 'Plug', tone: 'yellow', group: 'Tools', in: true, outs: ['out'], data: {url: '', tool: ''}},
  ifelse: {label: 'If / else', icon: 'ArrowsSplit2', tone: 'orange', group: 'Logic', in: true, outs: ['true', 'false'], data: {condition: ''}},
  while: {label: 'While', icon: 'Repeat', tone: 'orange', group: 'Logic', in: true, outs: ['loop', 'done'], data: {condition: '', max: 5}},
  approval: {label: 'User approval', icon: 'UserCheck', tone: 'orange', group: 'Logic', in: true, outs: ['approve', 'reject'], data: {message: 'Review before continuing.'}},
  transform: {label: 'Transform', icon: 'Transform', tone: 'violet', group: 'Data', in: true, outs: ['out'], data: {expression: ''}},
  setstate: {label: 'Set state', icon: 'Variable', tone: 'violet', group: 'Data', in: true, outs: ['out'], data: {key: '', value: ''}},
};
export const PALETTE_GROUPS = ['Core', 'Tools', 'Logic', 'Data'];
export const HANDLE_LABELS = {true: 'True', false: 'False', loop: 'Loop', done: 'Done', approve: 'Approve', reject: 'Reject'};
export const STEP_KINDS = Object.keys(STEP_LABELS).filter(k => k !== 'generate');

export function outputsOf(node) {
  if (node.type === 'classify') return (node.data.categories || []).map((_, i) => 'c' + i);
  return NODE_TYPES[node.type]?.outs || [];
}
export function outputLabel(node, handle) {
  if (node.type === 'classify') return node.data.categories?.[Number(handle.slice(1))] || handle;
  return HANDLE_LABELS[handle] || '';
}

// Name shown on the node card; `raw` means the name is an identifier, not a message key.
// Labels the viewer typed pass through the translator unchanged.
export function nodeTitle(node, agents = []) {
  const d = node.data || {};
  switch (node.type) {
    case 'agent': { const a = agents.find(x => x.id === d.agentId); return a ? {text: a.name, raw: true} : {text: d.label || 'My agent'}; }
    case 'model': { const m = researchModels.find(x => x.id === d.ref); return m ? {text: m.name, raw: true} : {text: 'Choose a model'}; }
    case 'app': { const a = applications.find(x => x.id === d.ref); return a ? {text: a.name} : {text: 'Choose an application'}; }
    case 'step': return {text: STEP_LABELS[d.kind] || 'Chemistry step'};
    case 'mcp': return d.url ? {text: d.tool || d.url, raw: true} : {text: 'MCP server'};
    case 'note': return {text: d.text || 'Note', raw: !!d.text};
    case 'start': return {text: 'Start'};
    default: return {text: d.label || NODE_TYPES[node.type]?.label || node.type};
  }
}

let seq = 0;
export const nodeId = type => `${type}-${Date.now().toString(36)}${(seq++).toString(36)}`;
export function createNode(type, position, data = {}) {
  const spec = NODE_TYPES[type];
  if (!spec) throw new Error('Unknown node type: ' + type);
  return {id: type === 'start' ? 'start' : nodeId(type), type, position, data: {...structuredClone(spec.data || {}), ...data}};
}
const edge = (source, target, sourceHandle = 'out') => ({id: `e-${source}-${sourceHandle}-${target}`, source, sourceHandle, target, targetHandle: 'in'});
export const edgeFor = edge;

export function blankFlow(id, now = Date.now()) {
  const start = createNode('start', {x: 0, y: 0});
  const agent = {...createNode('agent', {x: 300, y: 0}), id: 'agent-1'};
  return {id, name: 'New workflow', nodes: [start, agent], edges: [edge('start', 'agent-1')], createdAt: now, updatedAt: now};
}

// Ready-made graphs. Node ids are fixed so tests can refer to them.
const n = (id, type, x, y, data = {}) => ({...createNode(type, {x, y}, data), id});
export const FLOW_TEMPLATES = [
  {id: 'agent-approval', name: 'Agent with approval', icon: 'UserCheck',
    description: 'An agent drafts a result and a person approves it before it is returned.',
    build: () => ({nodes: [n('start', 'start', 0, 60), n('agent', 'agent', 260, 60, {label: 'Draft answer'}), n('approval', 'approval', 540, 60), n('end', 'end', 840, 0), n('revise', 'agent', 840, 160, {label: 'Revise'})],
      edges: [edge('start', 'agent'), edge('agent', 'approval'), edge('approval', 'end', 'approve'), edge('approval', 'revise', 'reject'), edge('revise', 'approval')]})},
  {id: 'screening-triage', name: 'Screening triage', icon: 'Filter',
    description: 'Clean a hit list with RDKit steps, then let an agent summarise what is left.',
    build: () => ({nodes: [n('start', 'start', 0, 80), n('input', 'step', 230, 80, {kind: 'input'}), n('clean', 'step', 480, 80, {kind: 'standardize'}), n('filter', 'step', 730, 80, {kind: 'filter'}),
      n('check', 'ifelse', 980, 80, {condition: 'state.count > 0'}), n('summary', 'agent', 1250, 0, {label: 'Summarise hits'}), n('end', 'end', 1520, 80)],
      edges: [edge('start', 'input'), edge('input', 'clean'), edge('clean', 'filter'), edge('filter', 'check'), edge('check', 'summary', 'true'), edge('check', 'end', 'false'), edge('summary', 'end')]})},
  {id: 'route-structure', name: 'Route by structure type', icon: 'ArrowsSplit2',
    description: 'Classify the input and send molecules, proteins and complexes to the right tool.',
    build: () => ({nodes: [n('start', 'start', 0, 150), n('classify', 'classify', 250, 150, {label: 'Structure type', categories: ['Small molecule', 'Protein', 'Complex']}),
      n('mol', 'app', 560, 0, {ref: 'validation'}), n('prot', 'app', 560, 150, {ref: 'protein-render'}), n('cplx', 'app', 560, 300, {ref: 'complex-render'}), n('end', 'end', 860, 150)],
      edges: [edge('start', 'classify'), edge('classify', 'mol', 'c0'), edge('classify', 'prot', 'c1'), edge('classify', 'cplx', 'c2'), edge('mol', 'end'), edge('prot', 'end'), edge('cplx', 'end')]})},
];
export function flowFromTemplate(template, id, now = Date.now()) {
  return {...blankFlow(id, now), name: template.name, templateId: template.id, ...template.build()};
}

// Order in which a run would visit the nodes: breadth-first from Start.
export function executionOrder(flow) {
  const order = [], seen = new Set(['start']), queue = ['start'];
  while (queue.length) {
    const id = queue.shift(); order.push(id);
    for (const e of flow.edges) if (e.source === id && !seen.has(e.target)) { seen.add(e.target); queue.push(e.target); }
  }
  return order.filter(id => flow.nodes.some(x => x.id === id));
}

// Problems that would stop the graph from being run, and loose ends worth fixing.
export function validateFlow(flow, agents = []) {
  const issues = [], add = (node, message, level = 'error') => issues.push({node, message, level});
  const starts = flow.nodes.filter(x => x.type === 'start');
  if (starts.length !== 1) add(null, 'A workflow needs exactly one Start node.');
  const reachable = new Set(executionOrder(flow));
  if (!flow.edges.some(e => e.source === 'start')) add('start', 'Connect Start to the first node.');
  for (const node of flow.nodes) {
    if (node.type === 'start' || node.type === 'note') continue;
    if (!reachable.has(node.id)) add(node.id, 'Not connected to Start.', 'warning');
    if (node.type === 'agent' && !agents.some(a => a.id === node.data.agentId)) add(node.id, 'Choose an agent for this node.');
    if ((node.type === 'model' || node.type === 'app') && !node.data.ref) add(node.id, node.type === 'model' ? 'Choose a research model.' : 'Choose an application.');
    if (node.type === 'mcp' && !/^https?:\/\//.test(node.data.url || '')) add(node.id, 'Enter the MCP server URL.');
    if ((node.type === 'ifelse' || node.type === 'while') && !node.data.condition?.trim()) add(node.id, 'Write the condition.');
    if (node.type === 'classify' && (node.data.categories || []).filter(c => c.trim()).length < 2) add(node.id, 'Classify needs at least two categories.');
    for (const h of outputsOf(node)) if (reachable.has(node.id) && !flow.edges.some(e => e.source === node.id && (e.sourceHandle || 'out') === h))
      add(node.id, outputsOf(node).length > 1 ? `The “${outputLabel(node, h)}” branch is not connected.` : 'Output is not connected.', 'warning');
  }
  if (!flow.nodes.some(x => x.type === 'end' && reachable.has(x.id))) add(null, 'Add an End node so the workflow returns a result.', 'warning');
  return issues;
}

export function serialiseFlow(flow, agents = [], serialiseAgent = a => a) {
  const used = new Set(flow.nodes.filter(x => x.type === 'agent').map(x => x.data.agentId));
  return {format: FLOW_FORMAT, version: FLOW_VERSION, name: flow.name,
    nodes: flow.nodes.map(({id, type, position, data}) => ({id, type, position: {x: Math.round(position.x), y: Math.round(position.y)}, data})),
    edges: flow.edges.map(({source, sourceHandle, target}) => ({source, sourceHandle: sourceHandle || 'out', target})),
    agents: agents.filter(a => used.has(a.id)).map(a => ({id: a.id, ...serialiseAgent(a)}))};
}
export function parseFlow(text, id) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  if (data?.format !== FLOW_FORMAT || data.version !== FLOW_VERSION) throw new Error('This file is not a workflow saved by this platform.');
  const nodes = (data.nodes || []).filter(x => NODE_TYPES[x.type]).map(x => ({id: String(x.id), type: x.type, position: {x: +x.position?.x || 0, y: +x.position?.y || 0}, data: {...structuredClone(NODE_TYPES[x.type].data || {}), ...x.data}}));
  if (nodes.filter(x => x.type === 'start').length !== 1) throw new Error('A workflow needs exactly one Start node.');
  const ids = new Set(nodes.map(x => x.id));
  const edges = (data.edges || []).filter(e => ids.has(e.source) && ids.has(e.target)).map(e => edge(e.source, e.target, e.sourceHandle || 'out'));
  return {...blankFlow(id), name: String(data.name || 'Imported workflow'), nodes, edges};
}

// Undo/redo over {nodes, edges} snapshots. Pure, so it is tested directly.
export const historyInit = present => ({past: [], present, future: []});
export const historyPush = (h, next, limit = 100) => ({past: [...h.past, h.present].slice(-limit), present: next, future: []});
export const historyUndo = h => h.past.length ? {past: h.past.slice(0, -1), present: h.past.at(-1), future: [h.present, ...h.future]} : h;
export const historyRedo = h => h.future.length ? {past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1)} : h;

export function readFlows(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage?.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter(x => x && typeof x.id === 'string' && Array.isArray(x.nodes)) : [];
  } catch { return []; }
}
function writeFlows(list) {
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify(list)); } catch { /* still updates this visit */ }
  globalThis.dispatchEvent?.(new CustomEvent(EVENT, {detail: list}));
}
export function useFlows() {
  const [list, setList] = useState(() => readFlows());
  useEffect(() => {
    const onChange = e => setList(e.detail);
    const onStorage = e => { if (e.key === KEY) setList(readFlows()); };
    window.addEventListener(EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener(EVENT, onChange); window.removeEventListener('storage', onStorage); };
  }, []);
  const commit = next => { setList(next); writeFlows(next); };
  return {
    list,
    add: flow => { commit([flow, ...readFlows()]); return flow; },
    save: flow => commit(readFlows().map(f => f.id === flow.id ? {...flow, updatedAt: Date.now()} : f)),
    remove: id => commit(readFlows().filter(f => f.id !== id)),
  };
}
