import {builtinPackage,loadBuiltinRecord} from './builtinDatasets';
import {chatModelBridge} from './desktopPreview';
// Agent Chat runtime: turns an Agent Builder definition into a cloud agent
// that runs in this browser, modelled on Syntara's chat loop (one model that
// streams its answer and calls tools as it goes).
//
// Tools come in two kinds, as in Syntara's "propose" tools:
// - Applications that already run in the browser (RDKit validation, properties,
//   similarity, substructure, deduplication, conversion) run for real here and
//   their results go back to the model.
// - Installed MOSA runs through the desktop bridge. The web version and other
//   research models show proposals that open their model pages.
// - Decisions (2026-11-26): `ask_user` lets the model put a multiple-choice
//   question to the person (OpenAI/Claude function calling, human in the loop),
//   and a model run that can happen in more than one place (this Mac, Compute
//   Canada) always stops on a "where to run" card first. The turn pauses with
//   the call unanswered; the person's choice becomes its result and the turn
//   continues. Places that need a sign-in show a login button on the card.
// External MCP servers are not connected until individual tool permissions can
// be enforced. Agent definitions keep them for future use.
import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import {streamOpenAI} from './openaiResponses';
import {platformOpenAIClient} from './platformOpenAI';
import {modelProvider} from './languageModels';
import {toolById} from './agentStore';
import {loadRDKit} from './structureRuntime';
import {analyzeMolecule} from '../science/js/chemistry';
import {compareMolecules} from '../science/js/molecularSimilarity';
import {parseMoleculeList,computeProperties,convertStructure,substructureSearch,deduplicate} from '../science/js/toolChemistry';
import {modelManifest} from '../science/js/modelRegistry';
import {DATASET_TOOL_DEFS,moleculesFromDataset,runDatasetTool} from './datasetTools';
import {chatDatasetStore} from './chatDatasets.js';
import {anthropicMessage, hydrateChatUploads} from './chatUploads.js';
import {projectContext, readProject} from './projectStore.js';
import {applyParamEdits, describeRunParams, runSummary} from './runParams.js';
import {MOSA_EDIT_PRESETS, mosaHandoffInput} from './moleculeDesign.js';
import {graphbanDatasetInput,graphbanInput} from './graphbanInput.js';

export const DEFAULT_MODEL = 'claude-opus-5-5';
const MAX_STEPS = 10;
const MAX_RESULT_CHARS = 24000;
/** Never silently replace the model selected on an agent. */
export function chatModel(agent) {
  const name = (agent?.model || '').trim();
  return {model: name, provider: modelProvider(name)};
}

const moleculesSchema = {
  type: 'array', minItems: 1, maxItems: 500,
  description: 'Molecules as SMILES, each with an optional short name.',
  items: {type: 'object', properties: {smiles: {type: 'string'}, name: {type: 'string'}}, required: ['smiles']},
};
function records(list) {
  const text = (list || []).map((m, i) => `${String(m.smiles || '').trim()} ${String(m.name || `mol-${i + 1}`).trim().replace(/\s+/g, '-')}`).join('\n');
  return parseMoleculeList(text);
}

// Browser applications that run for real. Keyed by application id in the catalog.
const APP_TOOLS = {
  validation: {
    name: 'validate_molecule',
    description: 'Check a small molecule with RDKit in the browser: SMILES syntax, valence, aromaticity, fragments and stereocentre warnings.',
    input_schema: {type: 'object', properties: {smiles: {type: 'string', description: 'SMILES string or Molfile'}}, required: ['smiles']},
    run: (rdkit, input) => analyzeMolecule(rdkit, String(input.smiles || '')),
    summary: r => r?.ok ? 'Valid structure' : `Failed: ${r?.error || 'could not parse'}`,
  },
  properties: {
    name: 'calculate_properties',
    description: 'Calculate molecular weight, Crippen cLogP, TPSA, H-bond donors and acceptors, rotatable bonds, rings, Fsp3 and Rule of Five violations with RDKit.',
    input_schema: {type: 'object', properties: {molecules: moleculesSchema}, required: ['molecules']},
    run: (rdkit, input) => computeProperties(rdkit, records(input.molecules)).map(r => ({name: r.name, smiles: r.smiles, ok: r.ok, values: r.values, ro5_violations: r.violations, error: r.error})),
    summary: r => `${r.filter(x => x.ok).length} / ${r.length} molecules calculated`,
    view: 'properties',
  },
  similarity: {
    name: 'compare_similarity',
    description: 'Tanimoto similarity of two molecules from Morgan fingerprints (RDKit). Measures fingerprint overlap, not activity or shape.',
    input_schema: {type: 'object', properties: {smiles_a: {type: 'string'}, smiles_b: {type: 'string'}}, required: ['smiles_a', 'smiles_b']},
    run: (rdkit, input) => compareMolecules(rdkit, String(input.smiles_a || ''), String(input.smiles_b || '')),
    summary: r => r?.ok ? `Tanimoto ${Number(r.score).toFixed(3)}` : `Failed: ${r?.error || ''}`,
    view: 'similarity',
  },
  substructure: {
    name: 'substructure_search',
    description: 'Find a SMARTS or SMILES pattern in a list of molecules (RDKit).',
    input_schema: {type: 'object', properties: {pattern: {type: 'string', description: 'SMARTS or SMILES pattern'}, molecules: moleculesSchema}, required: ['pattern', 'molecules']},
    run: (rdkit, input) => {
      const r = substructureSearch(rdkit, String(input.pattern || ''), records(input.molecules));
      return r.ok ? {ok: true, pattern: input.pattern, matched: r.matched, rows: r.rows.map(x => ({name: x.name, input: x.input, ok: x.ok, matches: x.count}))} : r;
    },
    summary: r => r?.ok ? `${r.matched} / ${r.rows.length} molecules match` : `Failed: ${r?.error || ''}`,
  },
  deduplication: {
    name: 'deduplicate_molecules',
    description: 'Group duplicate structures by RDKit canonical SMILES, optionally stripping salts and ignoring stereochemistry.',
    input_schema: {type: 'object', properties: {molecules: moleculesSchema, strip_salts: {type: 'boolean'}, ignore_stereo: {type: 'boolean'}}, required: ['molecules']},
    run: (rdkit, input) => {
      const r = deduplicate(rdkit, records(input.molecules), {stripSalts: input.strip_salts !== false, ignoreStereo: Boolean(input.ignore_stereo)});
      return {total: r.total, unique: r.unique.map(g => ({canonical: g.key, names: g.members.map(m => m.name)})), duplicate_groups: r.duplicates.length, invalid: r.invalid.map(m => ({name: m.name, input: m.input}))};
    },
    summary: r => `${r.unique.length} unique of ${r.total}`,
  },
  conversion: {
    name: 'convert_structure',
    description: 'Convert a SMILES string or Molfile into canonical SMILES, InChI, InChIKey and Molfile with RDKit.',
    input_schema: {type: 'object', properties: {structure: {type: 'string'}}, required: ['structure']},
    run: (rdkit, input) => { const r = convertStructure(rdkit, String(input.structure || '')); return r.ok ? {ok: true, outputs: Object.fromEntries(r.outputs)} : r; },
    summary: r => r?.ok ? 'Converted' : `Failed: ${r?.error || ''}`,
  },
};

/**
 * A calculation tool that takes a list of molecules also takes a dataset id, so
 * hundreds of rows never have to pass through the model.
 */
export function withDatasetInput(schema) {
  if (!schema?.properties?.molecules) return schema;
  return {
    ...schema,
    properties: {...schema.properties, dataset_id: {type: 'string', description: 'A dataset from list_datasets, used instead of molecules. Prefer this whenever the molecules are in one of the person\'s datasets.'}},
    required: (schema.required || []).filter(name => name !== 'molecules'),
  };
}

const ASK_USER = {
  name: 'ask_user',
  description: 'Ask the person to choose before you continue. They see the question as a card with one button per option, and this turn pauses until they pick one; the result is their choice. Use it only when the answer changes what you do next and you cannot sensibly decide yourself, such as which of several goals or targets they mean. Do not use it to confirm an obvious step, to ask for free text such as a SMILES (ask in your reply instead), or to ask where a model should run (the app asks that itself).',
  input_schema: {type: 'object', properties: {
    question: {type: 'string', description: 'One short question in the person\'s language.'},
    options: {type: 'array', minItems: 2, maxItems: 4, items: {type: 'object', properties: {
      label: {type: 'string', description: 'A few words.'},
      detail: {type: 'string', description: 'What happens if chosen, one short sentence.'},
    }, required: ['label']}},
    recommended: {type: 'integer', minimum: 0, maximum: 3, description: 'Index of the option you recommend, if any.'},
  }, required: ['question', 'options']},
};

/** `rl-diffusion` → `run_rl_diffusion`; MOSA keeps its original `run_mosa`. */
export const runToolName = id => modelManifest(id)?.agent?.tool || 'run_' + String(id).replace(/[^a-z0-9]+/gi, '_').toLowerCase();

/**
 * The manifest's parameter schema as a tool input schema. Lists the app fills at run
 * time (`x-enum-from`: MOSA's presets and adapters) become enums from `capabilities.enums`.
 */
export function toolSchema(parameters, enums = {}) {
  const properties = {};
  for (const [key, spec] of Object.entries(parameters?.properties || {})) {
    const out = {type: spec.type};
    for (const field of ['minimum', 'maximum', 'maxLength', 'enum']) if (spec[field] !== undefined) out[field] = spec[field];
    const list = spec['x-enum-from'] && enums[spec['x-enum-from']];
    if (Array.isArray(list) && list.length) out.enum = list.map(item => item.id ?? item);
    const text = spec.description || spec.title?.en;
    if (text) out.description = text + (spec['x-unit'] ? ` (${spec['x-unit']})` : '');
    properties[key] = out;
  }
  return {type: 'object', properties, required: [...(parameters?.required || [])]};
}

/**
 * What the app offers for each model an agent may run, keyed by model id. Asks with
 * `modelCapabilities`; an app build from before 2026-11-27 only knows MOSA's
 * `mosaCapabilities`, which is then used with the old run actions (`legacy`).
 */
export async function modelCapabilities(bridge, agent) {
  const out = {};
  if (!bridge) return out;
  const ids = (agent?.tools || []).map(toolById).filter(t => t?.kind === 'model' && modelManifest(t.ref)?.runtime).map(t => t.ref);
  for (const id of ids) {
    let caps = null;
    try { caps = await bridge.postMessage({action: 'modelCapabilities', model: id}); } catch { caps = null; }
    if ((!caps || typeof caps !== 'object') && id === 'mosa') {
      try { caps = await bridge.postMessage({action: 'mosaCapabilities'}); } catch { caps = null; }
      if (caps && typeof caps === 'object') caps = {...caps, legacy: true, enums: {presets: caps.presets || [], adapters: caps.adapters || []}, selected: {adapters: caps.selectedAdapter || ''}};
    }
    if (caps && typeof caps === 'object') out[id] = caps;
  }
  return out;
}

const LOCATION_TEXT = (label, locations) => 'Before it runs, the app asks the person where to run it (' + locations.map(place => `${place.id}: ${place.name}`).join('; ')
  + ') and shows a sign-in, set-up or deploy button for a place that is not ready; you do not choose. On this Mac it returns the actual results. On Compute Canada it submits a cluster job and returns the job number; the results arrive later, so say the job was submitted, do not wait for or invent results, and use get_model_job when the person asks about it. ';

/** Tool definitions for the API, plus how to run each one here. */
export function agentTools(agent, desktop = {}) {
  const chosen = (agent?.tools || []).map(toolById).filter(Boolean);
  const defs = [ASK_USER], handlers = {ask_user: {kind: 'ask'}};
  for (const tool of chosen) {
    const app = tool.kind === 'app' && APP_TOOLS[tool.ref];
    if (app) { defs.push({name: app.name, description: app.description, input_schema: withDatasetInput(app.input_schema)}); handlers[app.name] = {kind: 'run', app, appId: tool.ref}; }
  }
  // The person's own uploads. Always available: an agent that cannot read their
  // data can only work with what they paste, which is the main thing they asked for.
  for (const def of DATASET_TOOL_DEFS) { defs.push(def); handlers[def.name] = {kind: 'dataset', store: desktop.datasets}; }
  // Tests and older callers pass MOSA's capabilities alone.
  const models = desktop.models || (desktop.capabilities ? {mosa: {...desktop.capabilities, enums: desktop.capabilities.enums || {presets: desktop.capabilities.presets || [], adapters: desktop.capabilities.adapters || []}}} : {});
  const runnable = new Set();
  for (const tool of chosen) {
    const manifest = tool.kind === 'model' && modelManifest(tool.ref);
    const caps = manifest && desktop.bridge && models[tool.ref];
    if (!caps || !manifest.runtime) continue;
    runnable.add(tool.ref);
    const name = runToolName(tool.ref);
    const locations = Array.isArray(caps.locations) ? caps.locations : [];
    const places = locations.map(place => place.id);
    const schema = toolSchema(manifest.parameters, caps.enums);
    if(tool.ref==='mosa' && !caps.legacy) {
      schema.properties.dataset_id={type:'string',description:'For editing a molecule from a dataset, pass its ID from list_datasets (or builtin:<package ID>) and dataset_row instead of copying source_smiles. The approved server run stages the built-in dataset if missing.'};
      schema.properties.dataset_row={type:'integer',minimum:1,description:'One-based source row in that dataset. Ask which row if unspecified.'};
    }
    if (tool.ref === 'graphban') {
      schema.properties.dataset_id = {type:'string', description:'Use an attached or imported dataset ID instead of SMILES. The dataset can contain up to 100 rows.'};
      schema.required = schema.required.filter(key => key !== 'smiles');
    }
    if (places.length > 1) schema.properties.preferred_location = {type: 'string', enum: places, description: 'Only when the person already said where to run. The card still asks them.'};
    // Lists the app fills in (MOSA presets and adapters) are described to the model with their names.
    const lists = Object.entries(caps.enums || {}).map(([key, list]) => `${key}: ${JSON.stringify(list)}`).join('. ');
    const selected = Object.entries(caps.selected || {}).filter(([, v]) => v).map(([k, v]) => `selected ${k}: ${v}`).join('. ');
    defs.push({
      name,
      description: [manifest.agent?.description?.en || `Run ${manifest.name} and return its actual result. Never invent outputs.`,
        desktop.bridge.localOnly ? 'This run is available on this Mac through the paired desktop app. The person confirms before running. Report only the returned candidates.' : locations.length ? LOCATION_TEXT(manifest.name, locations) : 'It runs on this Mac and returns the actual results.',
        lists, selected].filter(Boolean).join(' '),
      input_schema: schema,
    });
    handlers[name] = {kind: 'model-run', store:desktop.datasets, defaultLocation: agent.runLocation, model: tool.ref, label: manifest.name, bridge: desktop.bridge, locations, enums: caps.enums || {}, legacy: Boolean(caps.legacy)};
  }
  if (runnable.size && !desktop.bridge?.localOnly) {
    defs.push({
      name: 'get_model_job',
      description: 'Look up a Compute Canada job that a model run submitted from this chat: its state and, once its results were fetched to this Mac, the results. Use it when the person asks about a submitted job. It does not wait.',
      input_schema: {type: 'object', properties: {job_id: {type: 'string', description: 'The job name returned when it was submitted (for example rldiff-20261127-101500).'}}, required: ['job_id']},
    });
    handlers.get_model_job = {kind: 'job', bridge: desktop.bridge};
  }
  const proposals = chosen.filter(x => x.kind === 'model' && !runnable.has(x.ref));
  if (proposals.length) {
    defs.push({
      name: 'propose_model_run',
      description: 'Propose running one of the lab’s research models. This website never runs research models: it shows the person a card to open the model page, where they prepare the request and run it in the HU LAB desktop app or with the hulab CLI. You receive no model output; never invent one. Available models: ' + proposals.map(m => `${m.ref} (${m.name})`).join('; '),
      input_schema: {type: 'object', properties: {
        model_id: {type: 'string', enum: proposals.map(m => m.ref)},
        inputs: {type: 'string', description: 'What to give the model, e.g. the SMILES and the goal, in one or two lines.'},
        reason: {type: 'string', description: 'Why this model fits, one sentence.'},
      }, required: ['model_id', 'inputs']},
    });
    handlers.propose_model_run = {kind: 'model'};
  }
  const viewers = chosen.filter(x => x.kind === 'app' && !APP_TOOLS[x.ref]);
  if (viewers.length) {
    defs.push({
      name: 'open_application',
      description: 'Suggest that the person opens one of the platform’s interactive applications (3D viewers, structure library) themselves. You receive nothing back. Available: ' + viewers.map(v => `${v.ref} (${v.name})`).join('; '),
      input_schema: {type: 'object', properties: {app_id: {type: 'string', enum: viewers.map(v => v.ref)}, what: {type: 'string', description: 'What to look at there, one line.'}}, required: ['app_id']},
    });
    handlers.open_application = {kind: 'open'};
  }
  const mcp = [];
  return {defs, handlers, mcp};
}

export function systemPrompt(agent, tools, context = '') {
  const runs = Object.entries(tools.handlers).filter(([, h]) => h.kind === 'model-run').map(([name, h]) => `${name} (${h.label})`);
  const lines = [
    `You are “${agent.name}”, an agent on HU LAB, a drug-discovery research platform. A researcher chats with you in the browser and expects you to carry out the task, not only describe it.`,
    agent.description ? `Purpose: ${agent.description}` : '',
    '',
    // What the person set on their project, so they do not retype it every chat.
    context || '',
    '## Instructions from the agent definition',
    agent.instructions?.trim() || '(none)',
    '',
    '## Doing the task',
    '- When a tool can answer, call it straight away. Do not announce what you are about to do, and do not ask for confirmation of an obvious step.',
    '- Call independent tools together in one step. When a tool fails, say what failed in one sentence and either fix the input or move on.',
    '- Ask a question only when the task cannot go ahead without the answer, for example a missing SMILES. Ask one short question.',
    '- If a needed tool is not available to you, say so and say what the person can do instead.',
    '- When the person must choose between a few options before you can go on, call ask_user instead of writing the options as text. When they answer in a message instead of on the card, follow the message.',
    '- If a tool result says the person is not signed in, remind them in one sentence to sign in (the card has the button) and stop there; do not retry until they have.',
    '',
    '## Writing the answer',
    '- Use the response language explicitly specified in the agent instructions. Otherwise reply in the language the person writes in. In Chinese, keep chemistry terms, model names and units in their usual English form.',
    '- Lead with the result or the decision. Length follows the question: two or three sentences for a simple question, short sections only for a real analysis.',
    '- The person already sees each tool call as a step with its result, a properties table and structure drawings. Do not paste tool output back as JSON or repeat every column; pick the numbers that matter and say what they mean.',
    '- Round numbers sensibly (MW 1 decimal, cLogP 2, TPSA 1, similarity 2–3) and give units where they exist.',
    '- Mark where each claim comes from: numbers from a tool are “RDKit” results; your own chemical reasoning is labelled as an interpretation or suggestion.',
    '- Use Markdown. Use a small table only to compare several molecules or options. Do not end with a routine summary, a list of next steps nobody asked for, or “let me know if…”.',
    '- These blocks render as styled cards; use them only when they help:',
    '  - ```steps with one step per line: `icon | title | one-line detail`. Icons: check, search, target, alert, idea, flask, atom, chart, repeat, flag.',
    '  - ```key for the main conclusion or a rule, ```warning for a risk or a common mistake, ```tip for a practical hint. Put a short title after the fence if useful, and one or two sentences inside.',
    '  - In a table, write a priority or risk as its own cell 高/中/低 (High/Medium/Low); it is shown as a coloured tag.',
    '',
    '## What the tools are',
    '- Tools that calculate (validation, properties, similarity, substructure, deduplication, conversion) run RDKit in the person’s browser; their results are real.',
    '- The person\'s own uploads are datasets kept in their browser. list_datasets, describe_dataset and query_dataset read them; write_dataset saves a result as a new one. Work from the dataset: pass `dataset_id` to a calculation tool instead of copying rows into the call, and never ask them to paste a list you could read. Row numbers in query results are the dataset\'s own, so write_dataset can keep rows by number.',
    '- Say which dataset a number came from, and that a filtered or saved subset is theirs to check. Never describe rows you did not read.',
    runs.length
      ? `- ${runs.join(', ')} run the model at a location offered by the tool. Report only returned results as model output. Other research models use proposal cards.`
      : '- Research models are never run from this chat. propose_model_run only shows the person a card with a link to the model page. Never present predicted, generated or simulated molecules as model output.',
    runs.length
      ? '- A failed model run says why in `code`: DECLINED (the person said no: do not retry unless asked), BUSY (another run, download or cluster task: try later), INVALID_INPUT (fix the parameters and call again), NOT_SIGNED_IN (ask them to sign in to HU LAB), NOT_READY (something is missing: say what, the card will offer the fix next time), CLUSTER_DISCONNECTED (ask them to sign in to Compute Canada again), SUBMIT_FAILED (the cluster refused the job: quote the reason), RUN_FAILED (give the log’s reason; never invent results).'
      : null,
    '- Ideas for new structures that you write yourself are your suggestions, not model output; say so, and check them with the RDKit tools when you can.',
  ];
  if (!tools.defs.length && !tools.mcp.length) lines.push('- This agent has no tools. Answer from your own knowledge and say so where it matters.');
  if ((agent.tools || []).some(id => toolById(id)?.kind === 'mcp')) lines.push('- Configured external MCP servers are unavailable in this chat. Do not claim to have used them.');
  return lines.filter(x => x !== null).join('\n');
}

function compact(value, depth = 0) {
  if (typeof value === 'string') return value.length > 4000 ? value.slice(0, 4000) + `… [${value.length - 4000} more characters]` : value;
  // Floating-point noise (180.15899999999996) would otherwise be copied into answers.
  if (typeof value === 'number') return !Number.isFinite(value) || Number.isInteger(value) ? value : Math.abs(value) >= 0.01 ? Math.round(value * 1000) / 1000 : Number(value.toPrecision(3));
  if (typeof value === 'boolean' || value == null) return value;
  if (typeof value === 'function' || depth > 6) return undefined;
  if (Array.isArray(value)) return value.slice(0, 300).map(v => compact(v, depth + 1)).concat(value.length > 300 ? [`… ${value.length - 300} more`] : []);
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) { if (/svg|image|depiction/i.test(k)) continue; const c = compact(v, depth + 1); if (c !== undefined) out[k] = c; }
    return out;
  }
  return undefined;
}
/** Native errors may lead with a code (`NOT_READY|…`) that the model can act on. */
export function agentError(error) {
  const text = error?.message || String(error);
  const match = text.match(/^([A-Z_]{3,32})\|([\s\S]*)$/);
  return match ? {code: match[1], message: match[2]} : {code: '', message: text};
}
const asText = data => { const s = JSON.stringify(data); return s.length > MAX_RESULT_CHARS ? s.slice(0, MAX_RESULT_CHARS) + '… [truncated]' : s; };

/**
 * A call that must wait for the person: `ask_user`, or a model run that can go to
 * more than one place (or needs a sign-in first). Returns the card to show, or null.
 */
export function decisionFor(block, tools, handoff) {
  const handler = tools.handlers[block.name];
  const input = block.input || {};
  if (handler?.kind === 'ask') {
    const options = (Array.isArray(input.options) ? input.options : []).slice(0, 4)
      .map((option, index) => ({id: String(index), label: String(option?.label || option || '').slice(0, 80), detail: String(option?.detail || '').slice(0, 240)}))
      .filter(option => option.label);
    if (options.length < 2) return null;
    const recommended = Number.isInteger(input.recommended) && options[input.recommended] ? String(input.recommended) : undefined;
    return {status: 'awaiting', kind: 'decision', question: String(input.question || '').slice(0, 300), options, recommended};
  }
  if (handler?.kind === 'model-run' && handler.locations?.length) {
    const preferred = [input.preferred_location, handler.defaultLocation].find(id => handler.locations.some(place => place.id === id));
    // The card shows what will run, not only where: a cluster job is submitted on
    // these parameters, so the person sees and can correct them first.
    const entries = describeRunParams(input, modelManifest(handler.model), handler.enums);
    const params = handoff ? entries
      .filter(param => !['dataset_id', 'dataset_row', 'source_smiles'].includes(param.key))
      .map(param => param.key === 'preset_id' ? {...param, options: param.options?.filter(option => MOSA_EDIT_PRESETS.has(option.id))} : param) : entries;
    return {status: 'awaiting', kind: 'location', model: handler.label, modelId: handler.model, locations: handler.locations, recommended: preferred,
      params, summary: runSummary(params), ...(handoff ? {mosaHandoff: handoff} : {})};
  }
  return null;
}

async function runTool(block, tools, signal) {
  const handler = tools.handlers[block.name];
  const input = block.input || {};
  if (!handler) return {content: `Unknown tool ${block.name}.`, is_error: true, view: {status: 'error', summary: 'Unknown tool'}};
  if (handler.kind === 'ask') return {content: 'The question could not be shown: give two to four options with labels.', is_error: true, view: {status: 'error', summary: 'Invalid question'}};
  if (handler.kind === 'model-run') {
    const callID = block.id;
    const {model, label, bridge} = handler;
    const legacy = handler.legacy;
    const cancel = () => { Promise.resolve(bridge.postMessage(legacy ? {action:'cancelMosa', callID} : {action:'cancelModel', model, callID})).catch(() => {}); };
    signal?.throwIfAborted();
    signal?.addEventListener('abort', cancel, {once:true});
    try {
      const request={...input};
      if (model === 'graphban') {
        try {
          if (input.dataset_id && input.smiles) throw new Error('Choose either a dataset or SMILES.');
          if (input.dataset_id) {
            const id = input.dataset_id;
            const key = typeof id === 'string' && id.startsWith('builtin:') ? id.slice(8) : '';
            let record = await (handler.store || chatDatasetStore).load(id);
            if (!record && builtinPackage(key)) record = await loadBuiltinRecord(key);
            request.smiles = graphbanDatasetInput(record);
          } else {
            request.smiles = graphbanInput(input.smiles);
          }
          delete request.dataset_id;
        } catch (error) {
          throw new Error('INVALID_INPUT|' + error.message);
        }
      } else if(input.dataset_id || input.dataset_row!=null){
        if(model!=='mosa'||!MOSA_EDIT_PRESETS.has(input.preset_id))throw new Error('INVALID_INPUT|This preset does not take a dataset molecule.');
        if(typeof input.dataset_id!=='string'||!Number.isInteger(Number(input.dataset_row))||Number(input.dataset_row)<1)throw new Error('INVALID_INPUT|Choose a dataset and a one-based row number.');
        const id=input.dataset_id, row=Number(input.dataset_row);
        const key=id.startsWith('builtin:')?id.slice(8):'';
        let record=await (handler.store||chatDatasetStore).load(id);
        if(!record&&builtinPackage(key))record=await loadBuiltinRecord(key);
        const smiles=record?.content?.rows?.[row-1]?.[record.meta.mapping?.structure];
        if(!smiles)throw new Error('INVALID_INPUT|That dataset row has no molecular structure.');
        if(input.source_smiles && input.source_smiles!==smiles)throw new Error('INVALID_INPUT|Starting molecule and dataset row do not match.');
        Object.assign(request,{source_smiles:smiles,dataset_row:row});
        if(record.meta.origin==='builtin'){
          request.dataset_id=record.meta.id;
          request.dataset_version=record.meta.source.sha256;
        }
      }
      const data = await bridge.postMessage(legacy ? {action:'runMosa', callID, request:JSON.stringify(request)}
        : {action:'runModel', model, callID, request:JSON.stringify(request)});
      if (data?.location === 'compute-canada') {
        return {content: asText({...data, note: 'Job submitted to the cluster. Results are not available yet; the person follows the job on its card in this chat or in Compute Canada → Jobs, and get_model_job reads it later. Do not invent results.'}),
          view: {status:'done', kind:'job', appId:model, model, label, summary:`Compute Canada · job ${data.slurmID}`, job:data.job, data}};
      }
      const {outputPath, ...result} = data || {};
      const count = Array.isArray(result.candidates) ? result.candidates.length : 0;
      const toolResult = model === 'graphban' && input.dataset_id && Array.isArray(result.candidates)
        ? {...result, candidates:result.candidates.map(({row,target,score,error})=>({row,target,score,error}))} : result;
      return {content:asText(toolResult), view:{status:'done', kind:'result', appId:model, summary:`${label} · ${count}`, data:{...result, outputPath}}};
    } catch (error) {
      if (signal?.aborted) throw error;
      const {code, message} = agentError(error);
      return {content: asText({error: `${label} failed: ${message}`, ...(code ? {code} : {})}), is_error:true, view:{status:'error', summary:message, ...(code ? {code} : {})}};
    } finally {
      signal?.removeEventListener('abort', cancel);
    }
  }
  if (handler.kind === 'job') {
    try {
      const [job] = await handler.bridge.postMessage({action:'jobStatus', jobs:String(input.job_id || '')}) || [];
      if (!job) return {content: 'No job with that name is recorded in this app.', is_error: true, view: {status:'error', summary:'Unknown job'}};
      let rows = null;
      if (job.hasResult) { try { rows = await handler.bridge.postMessage({action:'jobResult', job:job.id}); } catch { rows = null; } }
      const data = {...job, ...(rows ? {candidates: rows.candidates} : {}),
        note: job.hasResult ? 'Results fetched to this Mac.' : job.finished ? 'Finished; the person can fetch the results on the job card.' : 'Still on the cluster.'};
      return {content: asText(data), view: {status:'done', kind:'result', appId:job.model, summary:`${job.id} · ${job.stateLabel || job.state}`, data}};
    } catch (error) {
      const {message} = agentError(error);
      return {content: 'Could not read the job: ' + message, is_error: true, view: {status:'error', summary: message}};
    }
  }
  if (handler.kind === 'model') {
    const model = toolById('model:' + input.model_id);
    return {content: 'The card is shown to the person. The website does not run research models, so no output is available. Tell them what to run and continue without inventing results.',
      view: {status: 'proposed', kind: 'model', modelId: input.model_id, name: model?.name || input.model_id, inputs: input.inputs, reason: input.reason}};
  }
  if (handler.kind === 'open') {
    const app = toolById('app:' + input.app_id);
    return {content: 'Suggested to the person. Nothing is returned from the application.', view: {status: 'proposed', kind: 'open', appId: input.app_id, name: app?.name || input.app_id, what: input.what}};
  }
  if (handler.kind === 'dataset') {
    try {
      const {data, summary} = await runDatasetTool(block.name, input, handler.store || chatDatasetStore);
      return {content: asText(compact(data)), view: {status: 'done', kind: 'result', appId: 'datasets', summary}};
    } catch (error) {
      const {code, message} = agentError(error);
      return {content: asText({error: message, ...(code ? {code} : {})}), is_error: true, view: {status: 'error', summary: message}};
    }
  }
  try {
    const rdkit = await loadRDKit();
    let call = input, from = null;
    if (!input.molecules && input.dataset_id) {
      const picked = await moleculesFromDataset(input.dataset_id, handler.store || chatDatasetStore);
      from = picked.meta; call = {...input, molecules: picked.molecules};
    }
    const data = compact(handler.app.run(rdkit, call));
    const failed = data && data.ok === false;
    const summary = handler.app.summary(data) + (from ? ` · ${from.name}` : '');
    return {content: asText(from ? {dataset: from.name, rows: call.molecules.length, result: data} : data), is_error: failed || undefined,
      view: {status: failed ? 'error' : 'done', kind: 'result', appId: handler.appId, summary, view: handler.app.view, data}};
  } catch (e) {
    return {content: `Tool failed: ${e.message}`, is_error: true, view: {status: 'error', kind: 'result', appId: handler.appId, summary: e.message}};
  }
}

/**
 * Runs one turn: streams the reply, runs tool calls and loops until the model stops.
 * `history` is shared text/tool history ending with the person's message; every
 * message the turn produces is passed to `onMessage` in order.
 */
export async function runAgentTurn({apiKey, openAIRevision, agent, history, signal, onText, onMessage, onTool, onStep, client, datasets = chatDatasetStore, project = readProject(), desktopBridge = chatModelBridge()}) {
  const {model, provider} = chatModel(agent);
  if (!provider) throw new Error('Choose an OpenAI or Claude model in the Agent Builder.');
  if (!client && provider === 'anthropic' && !apiKey?.trim()) throw new Error('Add your Anthropic API key to start chatting.');
  client ??= provider === 'openai'
    ? platformOpenAIClient
    : new Anthropic({apiKey, dangerouslyAllowBrowser: true, maxRetries: 1});
  const bridge = desktopBridge;
  const tools = agentTools(agent, {bridge, models: await modelCapabilities(bridge, agent), datasets});
  // The project's settings and the person's datasets, read once per turn.
  const handoff = history.findLast(message => message.role === 'user' && typeof message.content === 'string')?.mosaHandoff;
  const handoffContext = handoff ? 'The person selected a specific RL-Diffusion candidate in the chat UI. Use this starting molecule for MOSA. For run_mosa choose a source-editing preset (grow, refine, more-polar). The app supplies the selected dataset row and shows the source on the confirmation card.' : '';
  const context = [projectContext(project, await datasets.list().catch(() => [])), handoffContext].filter(Boolean).join('\n\n');
  const messages = await hydrateChatUploads(history);
  const toolList = [...tools.defs];
  let usage = {input: 0, output: 0};
  for (let step = 0; step < MAX_STEPS; step++) {
    onStep?.(step);
    signal?.throwIfAborted();
    let message;
    if (provider === 'openai') {
      message = await streamOpenAI({client, model, instructions: systemPrompt(agent, tools, context), messages, tools: toolList, signal, onText, revision:openAIRevision});
    } else {
      const stream = client.beta.messages.stream({
        model, max_tokens: 32000, system: systemPrompt(agent, tools, context),
        // Agent tasks chain tool calls; Opus 5.5 defaults to medium effort.
        output_config: {effort: 'high'},
        messages: messages.map(anthropicMessage),
        ...(toolList.length ? {tools: toolList} : {}),
      }, {signal});
      stream.on('text', delta => onText?.(delta));
      message = await stream.finalMessage();
    }
    usage = {input: usage.input + (message.usage?.input_tokens || 0), output: usage.output + (message.usage?.output_tokens || 0)};
    const assistant = {role: 'assistant', content: message.content, ...(message.openai ? {openai: message.openai} : {})};
    messages.push(assistant); onMessage(assistant, {model: message.model});
    if (message.stop_reason === 'refusal') return {stop: 'refusal', detail: message.stop_details?.explanation || '', usage};
    if (message.stop_reason === 'pause_turn') continue;
    const calls = message.content.filter(b => b.type === 'tool_use');
    if (message.stop_reason !== 'tool_use' || !calls.length) return {stop: message.stop_reason, usage};
    const results = [];
    let waiting = null;
    for (const call of calls) {
      signal?.throwIfAborted();
      const source = call.name === 'run_mosa' ? handoff : null;
      const card = decisionFor(source ? {...call, input: mosaHandoffInput(call.input, source)} : call, tools, source);
      if (source && (!card || !MOSA_EDIT_PRESETS.has(call.input?.preset_id))) {
        const summary = 'This candidate needs a MOSA editing preset and a run confirmation.';
        onTool?.(call.id, {status: 'error', summary, tool: call.name});
        results.push({type: 'tool_result', tool_use_id: call.id, content: summary, is_error: true});
        continue;
      }
      if (card && !waiting) {
        waiting = {id: call.id, results, ...(source ? {mosaHandoff: source} : {})};
        onTool?.(call.id, {...card, tool: call.name});
        continue;
      }
      if (card) {
        onTool?.(call.id, {status: 'error', summary: 'One question at a time', tool: call.name});
        results.push({type: 'tool_result', tool_use_id: call.id, content: 'Not shown: only one question or run-location card can wait for the person at a time. Ask again after they answer.', is_error: true});
        continue;
      }
      onTool?.(call.id, {status: 'running', tool: call.name});
      const r = await runTool(call, tools, signal);
      signal?.throwIfAborted();
      onTool?.(call.id, {...r.view, tool: call.name});
      results.push({type: 'tool_result', tool_use_id: call.id, content: r.content, ...(r.is_error ? {is_error: true} : {})});
    }
    // The turn pauses; the other calls' results wait with the card for the person's answer.
    if (waiting) return {stop: 'awaiting_user', pending: waiting, usage};
    const user = {role: 'user', content: results};
    messages.push(user); onMessage(user);
  }
  return {stop: 'max_steps', usage};
}

/**
 * Turns the person's answer on a card into the waiting call's result. For a run
 * location it runs the call there now. `choice` is an option id, a location id,
 * or 'cancel'.
 */
export async function answerDecision({agent, call, choice, edits, mosaHandoff, signal, onTool, datasets = chatDatasetStore, desktopBridge = chatModelBridge()}) {
  const done = (content, view, error) => {
    onTool?.(call.id, {...view, tool: call.name});
    return {type: 'tool_result', tool_use_id: call.id, content, ...(error ? {is_error: true} : {})};
  };
  if (call.name === 'ask_user') {
    const option = (call.input?.options || [])[Number(choice)];
    const label = String(option?.label || option || choice);
    return done(JSON.stringify({chosen: label, ...(option?.detail ? {detail: option.detail} : {})}), {status: 'answered', summary: label});
  }
  if (choice === 'cancel') return done('The person chose not to run it now. Do not run it again unless they ask.', {status: 'answered', summary: 'Not run'});
  const bridge = desktopBridge;
  const tools = agentTools(agent, {bridge, models: await modelCapabilities(bridge, agent), datasets});
  if (!tools.handlers[call.name]) return done('This tool is no longer available here.', {status: 'error', summary: 'Unavailable'}, true);
  // What the person corrected on the card is what runs, within the manifest's range.
  const edited = edits && Object.keys(edits).length
    ? applyParamEdits(call.input || {}, edits, modelManifest(tools.handlers[call.name].model)) : (call.input || {});
  const source = call.name === 'run_mosa' ? mosaHandoff : null;
  if (source && !MOSA_EDIT_PRESETS.has(edited.preset_id)) {
    const summary = 'Choose a MOSA editing preset for the selected candidate.';
    return done(summary, {status: 'error', summary}, true);
  }
  onTool?.(call.id, {status: 'running', tool: call.name, location: choice});
  const input = source ? mosaHandoffInput(edited, source) : edited;
  const r = await runTool({...call, input: {...input, location: choice}}, tools, signal);
  return done(r.content, {...r.view, location: choice, ...(source ? {mosaHandoff: source} : {})}, r.is_error);
}

/** Short, readable message for an API or network error. */
export function errorText(e) {
  if (e?.name === 'AbortError' || e instanceof Anthropic.APIUserAbortError || e instanceof OpenAI.APIUserAbortError) return '';
  if (e instanceof Anthropic.AuthenticationError || e instanceof OpenAI.AuthenticationError) return 'The API key was not accepted. Check it in Chat settings.';
  if (e instanceof Anthropic.PermissionDeniedError || e instanceof OpenAI.PermissionDeniedError) return 'This API key cannot use this model.';
  if (e instanceof Anthropic.NotFoundError || e instanceof OpenAI.NotFoundError) return 'The model was not found. Check the language model on the agent.';
  if (e instanceof Anthropic.RateLimitError || e instanceof OpenAI.RateLimitError) return 'Rate limit reached. Wait a moment and try again.';
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach the Anthropic API from this browser.';
  if (e instanceof OpenAI.APIConnectionError) return 'Could not reach the OpenAI API from this browser.';
  if (e instanceof Anthropic.APIError) return e.error?.error?.message || e.message;
  if (e instanceof OpenAI.APIError) return e.error?.message || e.message;
  return e?.message || String(e);
}
