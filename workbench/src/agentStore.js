// Agent Builder: agent definitions the viewer writes. An agent is a language
// model, instructions and a set of tools drawn from the platform's research
// models and applications (plus MCP servers the viewer names). Definitions are
// kept in this browser's localStorage and exported as JSON; nothing here runs
// an agent or calls a model.
import {useEffect,useState} from 'react';
import {researchModels} from '../science/js/modelCatalog.js';
import {applications} from './applicationCatalog.js';

export const AGENT_FORMAT = 'hu-lab.agent';
export const AGENT_VERSION = 1;
const KEY = 'hu-agents';
const EVENT = 'hu-agents-change';

// Suggestions only: the viewer runs the agent with whichever model they have.
export const LLM_SUGGESTIONS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'qwen3-32b (local)', 'llama-4-scout (local)'];

// Every tool an agent can be given, keyed `model:<id>`, `app:<id>` or `mcp:<url>`.
export const TOOL_CHOICES = [
  ...researchModels.map(m => ({id: 'model:' + m.id, kind: 'model', ref: m.id, name: m.name, raw: true, group: m.task, icon: 'Cube'})),
  ...applications.map(a => ({id: 'app:' + a.id, kind: 'app', ref: a.id, name: a.name, group: a.category, icon: a.icon})),
];
export const toolById = id => TOOL_CHOICES.find(x => x.id === id) || (id?.startsWith('mcp:') ? {id, kind: 'mcp', ref: id.slice(4), name: id.slice(4), raw: true, group: 'MCP', icon: 'Plug'} : null);

const pick = (...ids) => ids.filter(id => toolById(id));
export const MOLECULE_DESIGN_TEMPLATE_ID = 'small-molecule-design';
export const AGENT_TEMPLATES = [
  {id: MOLECULE_DESIGN_TEMPLATE_ID, startInChat: true, name: 'Small-molecule design Agent', icon: 'Atom', model: 'gpt-6.1-sol',
    description: 'Sample new small molecules with RL-Diffusion, then edit a selected candidate with MOSA and compare its properties.',
    instructions: [
      'Help the researcher sample, screen, and edit small-molecule candidates. Choose the workflow from their goal and the inputs they have.',
      'For a new batch with no starting molecule, use run_rl_diffusion. Use the default count and seed unless the person specifies them. Set optional sampling targets only when explicitly requested.',
      'To edit an existing structure, use run_mosa with an available edit preset. Use dataset_id and the one-based dataset_row for an attached dataset. Ask which row if none is selected. MOSA de novo is also suitable when the person explicitly requests it or an available generation preset fits their goal.',
      'For a sample-then-edit request, wait for real RL-Diffusion results. Validate structures, remove duplicates and use RDKit properties and the project criteria to shortlist a few distinct candidates. Ask which candidate to edit, or direct the person to Edit with MOSA in the result details. Proceed with the selected candidate only.',
      'For a selected candidate, use an edit preset that fits the requested change. If the goal is missing, use ask_user to offer applicable edit presets: more-polar (lower LogP and higher TPSA), refine (raise QED and preserve MW), or grow (increase MW and HBD). Show the preset trade-offs. Use the run confirmation card for the edit and location.',
      'Compare edited candidates with their starting structure using the same RDKit descriptors for MW, LogP and TPSA, plus Tanimoto similarity when useful. Report target values, calculated descriptors and any other model scores with their respective sources. Leave unavailable measurements blank. A sampling affinity target is a requested condition.',
      'Use real results only. A queued run has no returned molecules yet. Never submit a second-stage run while the first stage is pending or generate extra runs after a decline.',
    ].join('\n'),
    tools: pick('model:rl-diffusion', 'model:mosa', 'app:validation', 'app:deduplication', 'app:properties', 'app:similarity')},
  {id: 'lead-optimiser', name: 'Lead optimisation agent', icon: 'Target',
    description: 'Propose edits to a lead, then check properties and closeness to the lead.',
    instructions: 'You help a medicinal chemist optimise a lead compound.\n1. Ask for the lead SMILES and the properties to improve.\n2. Use MOSA to propose edited structures.\n3. Validate every structure, calculate its properties and its Tanimoto similarity to the lead.\n4. Report a short table and say which results came from tools.',
    tools: pick('model:mosa', 'app:validation', 'app:properties', 'app:similarity')},
  {id: 'mosa-design', runtimeModel: 'mosa', name: 'MOSA Agent', icon: 'Atom', model: 'gpt-6.1-sol',
    description: 'Generate or edit small molecules with MOSA and inspect the returned structures.',
    instructions: 'Use MOSA for small-molecule generation and editing. For edits, obtain the starting SMILES and the requested change. For generation, choose an available preset that matches the request. Use the selected adapter and start with one candidate unless the user asks for more. When execution is available, use run_mosa and let the user confirm the location. Validate the returned SMILES and use measured or calculated properties only when a supporting tool supplies them. For edits, compare with the starting molecule when useful. If only a proposal or a job ID is available, report its status and wait for actual results.',
    tools: pick('model:mosa', 'app:validation', 'app:properties', 'app:similarity')},
  {id: 'rl-diffusion-sampling', runtimeModel: 'rl-diffusion', name: 'RL-Diffusion Agent', icon: 'Cube', model: 'gpt-6.1-sol',
    description: 'Sample small molecules with RL-Diffusion and inspect their structures and calculated properties.',
    instructions: 'Use RL-Diffusion to sample new small molecules from parameters. A starting molecule is unnecessary. Use the model defaults unless the user specifies a sample count or seed. Include optional property targets only when requested. When execution is available, use run_rl_diffusion and let the user confirm the location. Summarise the returned samples and validate readable SMILES before calculating properties. Distinguish requested targets from values actually calculated for a candidate. If the platform offers a proposal or a queued job, report that status until results arrive.',
    tools: pick('model:rl-diffusion', 'app:validation', 'app:properties')},
  {id: 'mac-amp-peptides', runtimeModel: 'mac-amp', name: 'MAC-AMP Agent', icon: 'Cube', model: 'gpt-6.1-sol',
    description: 'Design antimicrobial peptide candidates with MAC-AMP for a target bacterium.',
    instructions: [
      'Design antimicrobial peptides with MAC-AMP for a specified target bacterium (such as E. coli).',
      'Use the requested peptide count and maximum sequence length when specified, or model defaults otherwise.',
      'Report results as in-silico predictions and note any service, checkpoint, or target requirements clearly.',
    ].join('\n'),
    tools: pick('model:mac-amp')},
  {id: 'screening-triage', name: 'Screening triage agent', icon: 'Filter',
    description: 'Clean a hit list, remove duplicates and find the hits that share a scaffold.',
    instructions: 'You triage a virtual-screening hit list.\nValidate the structures, remove duplicates, search for the scaffold the user names and summarise what was kept and why. Never describe a filter result as biological activity.',
    tools: pick('app:validation', 'app:deduplication', 'app:substructure', 'app:properties')},
  {id: 'structure-qa', name: 'Structure QA agent', icon: 'ShieldLock',
    description: 'Check molecules and protein files before they go into a model.',
    instructions: 'You check structures before modelling.\nValidate small molecules, convert formats when asked, and open protein or complex files to report chains and ligands. Flag anything that fails validation.',
    tools: pick('app:validation', 'app:conversion', 'app:protein-render', 'app:complex-render')},
  {id: 'property-profiler', name: 'Property profiling agent', icon: 'ChartBar',
    description: 'Describe a compound set by its drug-like properties and outliers.',
    instructions: 'You profile a set of compounds.\nCalculate molecular weight, LogP, TPSA, donors and acceptors, list Rule of Five violations and point out outliers. Say that cLogP is a Crippen estimate.',
    tools: pick('app:properties', 'app:validation', 'app:builtin')},
  {id: 'model-guide', name: 'Research model guide', icon: 'Book2',
    description: 'Help someone choose which of the lab’s models fits their data.',
    instructions: 'You help researchers choose one of the lab’s models.\nAsk what data they have and what they want to predict or design, then recommend models from the catalog with their input format and where to get the weights.',
    tools: pick(...researchModels.slice(0, 6).map(m => 'model:' + m.id))},
];

export function blankAgent(id, now = Date.now()) {
  return {id, name: 'New agent', description: '', model: LLM_SUGGESTIONS[0], instructions: '', tools: [], createdAt: now, updatedAt: now};
}
export function agentFromTemplate(template, id, now = Date.now()) {
  const agent = blankAgent(id, now);
  return {...agent, model: template.model ?? agent.model, name: template.name, description: template.description, instructions: template.instructions, tools: [...template.tools], templateId: template.id};
}
export function activateAgentTemplate(template, agents, t) {
  const id = 'resource-' + template.id;
  return agents.get(id) || agents.add({...agentFromTemplate(template, id), name:t(template.name), description:t(template.description)});
}
export const newId = (prefix = 'agent') => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

export function validateAgent(agent) {
  const issues = [];
  if (!agent.name?.trim()) issues.push('Give the agent a name.');
  if (!agent.model?.trim()) issues.push('Choose a language model.');
  if (!agent.instructions?.trim()) issues.push('Write instructions for the agent.');
  for (const id of agent.tools || []) if (!toolById(id)) issues.push(`Unknown tool: ${id}`);
  return issues;
}

export function serialiseAgent(agent) {
  return {format: AGENT_FORMAT, version: AGENT_VERSION, name: agent.name, description: agent.description, model: agent.model, instructions: agent.instructions,
    tools: (agent.tools || []).map(id => { const t = toolById(id); return t ? {type: t.kind, id: t.ref, name: t.name} : {type: 'unknown', id}; })};
}
export function parseAgent(text, id) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  if (data?.format !== AGENT_FORMAT || data.version !== AGENT_VERSION) throw new Error('This file is not an agent saved by this platform.');
  const tools = (Array.isArray(data.tools) ? data.tools : []).map(t => t.type === 'mcp' ? 'mcp:' + t.id : `${t.type}:${t.id}`).filter(x => toolById(x));
  return {...blankAgent(id), name: String(data.name || 'Imported agent'), description: String(data.description || ''), model: String(data.model || ''), instructions: String(data.instructions || ''), tools};
}

export function readAgents(storage = globalThis.localStorage) {
  try {
    const list = JSON.parse(storage?.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter(x => x && typeof x.id === 'string') : [];
  } catch { return []; }
}
function writeAgents(list, requireStorage = false) {
  try {
    globalThis.localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    if (requireStorage) throw new Error('Could not save locally. Check available browser storage.');
  }
  globalThis.dispatchEvent?.(new CustomEvent(EVENT, {detail: list}));
}

export function useAgents() {
  const [list, setList] = useState(() => readAgents());
  useEffect(() => {
    const onChange = e => setList(e.detail);
    const onStorage = e => { if (e.key === KEY) setList(readAgents()); };
    window.addEventListener(EVENT, onChange);
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener(EVENT, onChange); window.removeEventListener('storage', onStorage); };
  }, []);
  const commit = (next, requireStorage) => { writeAgents(next, requireStorage); setList(next); };
  return {
    list,
    get: id => list.find(a => a.id === id),
    add: agent => { commit([agent, ...readAgents().filter(item => item.id !== agent.id)], true); return agent; },
    save: agent => commit(readAgents().map(a => a.id === agent.id ? {...agent, updatedAt: Date.now()} : a)),
    remove: id => commit(readAgents().filter(a => a.id !== id)),
  };
}
