// Template workflows process molecules locally with RDKit in the browser.
// Candidate steps import a user-supplied list from an offline model run.
// Imported candidates retain manual provenance and are never labelled model output.
import {parseMoleculeList, computeProperties, deduplicate} from './toolChemistry.js';

export const WORKFLOW_FORMAT = 'hu-lab.workflow';
export const WORKFLOW_VERSION = 1;
const FP = JSON.stringify({radius: 2, nBits: 2048});

// A short list of reactive or unstable groups that medicinal chemists usually
// flag. It is a teaching subset, not a full PAINS or Brenk filter.
export const ALERTS = [
  ['nitro', 'Aromatic nitro', '[a][$([N+](=O)[O-]),$(N(=O)=O)]'],
  ['aldehyde', 'Aldehyde', '[CX3H1](=O)[#6]'],
  ['acyl-halide', 'Acyl halide', '[CX3](=O)[Cl,Br,I]'],
  ['azo', 'Azo group', '[#6]N=N[#6]'],
  ['thiol', 'Free thiol', '[SX2H1]'],
  ['epoxide', 'Epoxide or aziridine', 'C1[O,N]C1'],
  ['isocyanate', 'Isocyanate', 'N=C=[O,S]'],
  ['peroxide', 'Peroxide', '[OX2][OX2]'],
];

export const STEP_LABELS = {
  input: 'Input molecules',
  generate: 'Import candidates',
  standardize: 'Standardise and deduplicate',
  filter: 'Property filter',
  substructure: 'Substructure filter',
  alerts: 'Structural alerts',
  similarity: 'Similarity to reference',
  rank: 'Rank and select',
};

const IMATINIB = 'Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1';
// Approved kinase inhibitors with their published structures. Used as a manual
// candidate list, labelled as manual input.
const KINASE_INHIBITORS = `Cc1ccc(cc1Nc1nccc(n1)-c1cccnc1)C(=O)Nc1cc(cc(c1)C(F)(F)F)-n1cnc(C)c1 Nilotinib
Cc1nc(Nc2ncc(s2)C(=O)Nc2c(C)cccc2Cl)cc(n1)N1CCN(CCO)CC1 Dasatinib
COc1cc(Nc2c(cnc3cc(OCCCN4CCN(C)CC4)c(OC)cc23)C#N)c(Cl)cc1Cl Bosutinib
Cc1ccc(cc1C#Cc1cnc2cccnn12)C(=O)Nc1ccc(CN2CCN(C)CC2)c(c1)C(F)(F)F Ponatinib
COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1 Gefitinib
COCCOc1cc2ncnc(Nc3cccc(c3)C#C)c2cc1OCCOC Erlotinib
CS(=O)(=O)CCNCc1ccc(o1)-c1ccc2ncnc(Nc3ccc(OCc4cccc(F)c4)c(Cl)c3)c2c1 Lapatinib
CNC(=O)c1cc(Oc2ccc(NC(=O)Nc3ccc(Cl)c(c3)C(F)(F)F)cc2)ccn1 Sorafenib
Cc1ccc(cc1Nc1nccc(n1)-c1cccnc1)C(=O)Nc1cc(cc(c1)C(F)(F)F)-n1cnc(C)c1.Cl Nilotinib-HCl`;
const LIBRARY = `${IMATINIB} Imatinib
Cc1ccc(cc1Nc1nccc(n1)-c1cccnc1)NC(=O)c1ccc(CN2CCN(C)CC2)cc1 Imatinib-rewritten
${IMATINIB}.CS(=O)(=O)O Imatinib-mesylate
Cc1ccc(cc1Nc1nccc(n1)-c1cccnc1)C(=O)Nc1cc(cc(c1)C(F)(F)F)-n1cnc(C)c1 Nilotinib
Cc1nc(Nc2ncc(s2)C(=O)Nc2c(C)cccc2Cl)cc(n1)N1CCN(CCO)CC1 Dasatinib
COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1 Gefitinib
CNC(=O)c1cc(Oc2ccc(NC(=O)Nc3ccc(Cl)c(c3)C(F)(F)F)cc2)ccn1 Sorafenib
O=C1CN(/N=C/c2ccc([N+](=O)[O-])o2)C(=O)N1 Nitrofurantoin
CC(C)Cc1ccc(cc1)C(C)C(=O)O Ibuprofen
CC(=O)Nc1ccc(O)cc1 Paracetamol
Cn1cnc2c1c(=O)n(C)c(=O)n2C Caffeine
CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CC[C@@H](O)C[C@@H](O)CC(=O)O Atorvastatin
CCCCCCCCCCCCCCCCCC(=O)O Stearic-acid
c1cccc1 Broken-ring`;
const SMALL_DRUGS = `CC(=O)Nc1ccc(O)cc1 Paracetamol
CC(C)Cc1ccc(cc1)C(C)C(=O)O Ibuprofen
COc1ccc2cc(ccc2c1)C(C)C(=O)O Naproxen
CN1CCC[C@H]1c1cccnc1 Nicotine
Clc1ccc2c(c1)C(=NCC(=O)N2C)c1ccccc1 Diazepam
CC(C)NCC(O)COc1cccc2ccccc12 Propranolol
CN(C)CCCN1c2ccccc2CCc2ccccc21 Imipramine
O=C(O)Cc1ccccc1Nc1c(Cl)cccc1Cl Diclofenac`;

const COXIBS = `CS(=O)(=O)c1ccc(cc1)C1=C(C(=O)OC1)c1ccccc1 Rofecoxib
Cc1ccc(cn1)-c1ncc(Cl)cc1-c1ccc(cc1)S(C)(=O)=O Etoricoxib
Cc1onc(-c2ccccc2)c1-c1ccc(cc1)S(N)(=O)=O Valdecoxib
CCC(=O)NS(=O)(=O)c1ccc(cc1)-c1c(C)onc1-c1ccccc1 Parecoxib
Cc1ccc(Nc2c(F)cccc2Cl)c(CC(O)=O)c1 Lumiracoxib
O=C(O)Cc1ccccc1Nc1c(Cl)cccc1Cl Diclofenac`;
const CELECOXIB = 'Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1';
const ORAL_DRUGS = `CC(=O)Oc1ccccc1C(=O)O Aspirin
CN(C)C(=N)N=C(N)N Metformin
CC(C)Cc1ccc(cc1)C(C)C(=O)O Ibuprofen
CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CC[C@@H](O)C[C@@H](O)CC(=O)O Atorvastatin
CCCc1nn(C)c2c(=O)[nH]c(-c3cc(S(=O)(=O)N4CCN(C)CC4)ccc3OCC)nc12 Sildenafil
${IMATINIB} Imatinib
CS(=O)(=O)CCNCc1ccc(o1)-c1ccc2ncnc(Nc3ccc(OCc4cccc(F)c4)c(Cl)c3)c2c1 Lapatinib
Cc1ccc(cc1C#Cc1cnc2cccnn12)C(=O)Nc1ccc(CN2CCN(C)CC2)c(c1)C(F)(F)F Ponatinib
CN1CCC[C@H]1c1cccnc1 Nicotine
Cn1cnc2c1c(=O)n(C)c(=O)n2C Caffeine`;
const MESSY_SET = `CC(=O)Oc1ccccc1C(=O)O Aspirin
OC(=O)c1ccccc1OC(C)=O Aspirin-reordered
CN(C)C(=N)N=C(N)N Metformin
CN(C)C(=N)N=C(N)N.Cl Metformin-HCl
${IMATINIB}.CS(=O)(=O)O Imatinib-mesylate
${IMATINIB} Imatinib
C[C@H](N)C(=O)O L-Alanine
C[C@@H](N)C(=O)O D-Alanine
CC(N)C(=O)O Alanine
Cn1cnc2c1c(=O)n(C)c(=O)n2C.O Caffeine-hydrate
c1cccc1 Broken-ring`;
const REACTIVE_SET = `O=C1CN(/N=C/c2ccc([N+](=O)[O-])o2)C(=O)N1 Nitrofurantoin
Cc1ncc([N+](=O)[O-])n1CCO Metronidazole
CC(C)(C)NCC(O)c1ccc(O)c(CO)c1 Salbutamol
C[C@H](CS)C(=O)N1CCC[C@H]1C(=O)O Captopril
NC(=O)c1ccccc1 Benzamide
O=Cc1ccc(O)c(OC)c1 Vanillin
CC(=O)Nc1ccc(O)cc1 Paracetamol
OC(=O)c1ccccc1O Salicylic-acid`;

const ALL_ALERTS = ALERTS.map(a => a[0]);
// Categories: Molecule design, Screening, Data preparation.
export const TEMPLATES = [
  {id: 'lead-optimisation', name: 'Lead optimisation', icon: 'Target', category: 'Molecule design', mosa: true,
    summary: 'Import offline edits, then keep candidates that stay drug-like and close to the lead.',
    steps: [
      {kind: 'input', params: {text: `${IMATINIB} Imatinib`}},
      {kind: 'generate', params: {mode: 'edit', conditions: [{property: 'LogP', goal: 'decrease', target: ''}, {property: 'QED', goal: 'increase', target: ''}], candidates: KINASE_INHIBITORS}},
      {kind: 'standardize', params: {stripSalts: true, ignoreStereo: false}},
      {kind: 'filter', params: {maxViolations: 1, maxTPSA: 140, maxRotB: 10}},
      {kind: 'alerts', params: {alerts: ALL_ALERTS}},
      {kind: 'similarity', params: {fromInput: true, reference: '', min: 0.2}},
      {kind: 'rank', params: {by: 'similarity', order: 'desc', top: 5}},
    ]},
  {id: 'lower-lipophilicity', name: 'Lower lipophilicity', icon: 'ArrowDown', category: 'Molecule design', mosa: true,
    summary: 'Import offline candidates, then rank close analogues by lower LogP.',
    steps: [
      {kind: 'input', params: {text: `${CELECOXIB} Celecoxib`}},
      {kind: 'generate', params: {mode: 'edit', conditions: [{property: 'LogP', goal: 'decrease', target: ''}, {property: 'TPSA', goal: 'preserve', target: ''}], candidates: COXIBS}},
      {kind: 'standardize', params: {stripSalts: true, ignoreStereo: false}},
      {kind: 'filter', params: {maxViolations: 0, maxTPSA: 140, maxRotB: 10}},
      {kind: 'similarity', params: {fromInput: true, reference: '', min: 0.15}},
      {kind: 'rank', params: {by: 'logp', order: 'asc', top: 5}},
    ]},
  {id: 'de-novo', name: 'De novo design', icon: 'Sparkles', category: 'Molecule design', mosa: true,
    summary: 'Import offline candidates, then filter and rank by closeness to the target property profile.',
    steps: [
      {kind: 'generate', params: {mode: 'de_novo', conditions: [{property: 'MW', goal: 'around', target: '300'}, {property: 'LogP', goal: 'around', target: '2.5'}, {property: 'TPSA', goal: 'around', target: '50'}], candidates: SMALL_DRUGS}},
      {kind: 'standardize', params: {stripSalts: true, ignoreStereo: false}},
      {kind: 'filter', params: {maxViolations: 0, maxTPSA: 90, maxRotB: 8}},
      {kind: 'alerts', params: {alerts: ALL_ALERTS}},
      {kind: 'rank', params: {by: 'profile', order: 'asc', top: 5}},
    ]},
  {id: 'library-triage', name: 'Library triage', icon: 'Filter', category: 'Screening',
    summary: 'Clean a compound list, drop molecules that fail drug-likeness or carry alerts, rank by similarity.',
    steps: [
      {kind: 'input', params: {text: LIBRARY}},
      {kind: 'standardize', params: {stripSalts: true, ignoreStereo: false}},
      {kind: 'filter', params: {maxViolations: 1, maxTPSA: 140, maxRotB: 10}},
      {kind: 'alerts', params: {alerts: ALL_ALERTS}},
      {kind: 'similarity', params: {fromInput: false, reference: IMATINIB, min: 0}},
      {kind: 'rank', params: {by: 'similarity', order: 'desc', top: 5}},
    ]},
  {id: 'analogue-search', name: 'Analogue search', icon: 'LayersIntersect', category: 'Screening',
    summary: 'Find the molecules in a list that are most similar to a reference compound.',
    steps: [
      {kind: 'input', params: {text: LIBRARY}},
      {kind: 'standardize', params: {stripSalts: true, ignoreStereo: false}},
      {kind: 'similarity', params: {fromInput: false, reference: IMATINIB, min: 0.3}},
      {kind: 'rank', params: {by: 'similarity', order: 'desc', top: 10}},
    ]},
  {id: 'scaffold-filter', name: 'Scaffold filter', icon: 'Hierarchy', category: 'Screening',
    summary: 'Keep molecules that contain a chosen scaffold, here the quinazoline core, then check drug-likeness.',
    steps: [
      {kind: 'input', params: {text: `${KINASE_INHIBITORS}\n${IMATINIB} Imatinib`}},
      {kind: 'standardize', params: {stripSalts: true, ignoreStereo: false}},
      {kind: 'substructure', params: {smarts: 'c1ncnc2ccccc12', mode: 'include'}},
      {kind: 'filter', params: {maxViolations: 1, maxTPSA: 140, maxRotB: 10}},
      {kind: 'rank', params: {by: 'mw', order: 'asc', top: 10}},
    ]},
  {id: 'drug-likeness', name: 'Drug-likeness check', icon: 'CircleCheck', category: 'Screening',
    summary: 'Compute properties for a list and keep the molecules within Rule of Five, TPSA and flexibility limits.',
    steps: [
      {kind: 'input', params: {text: ORAL_DRUGS}},
      {kind: 'standardize', params: {stripSalts: true, ignoreStereo: false}},
      {kind: 'filter', params: {maxViolations: 0, maxTPSA: 140, maxRotB: 10}},
      {kind: 'rank', params: {by: 'tpsa', order: 'asc', top: 20}},
    ]},
  {id: 'dataset-cleanup', name: 'Dataset cleanup', icon: 'Refresh', category: 'Data preparation',
    summary: 'Remove unreadable records, salts, solvents and duplicates before using a list anywhere else.',
    steps: [
      {kind: 'input', params: {text: MESSY_SET}},
      {kind: 'standardize', params: {stripSalts: true, ignoreStereo: false}},
    ]},
  {id: 'reactive-groups', name: 'Reactive group screen', icon: 'AlertTriangle', category: 'Data preparation',
    summary: 'Flag molecules that carry common reactive or unstable groups.',
    steps: [
      {kind: 'input', params: {text: REACTIVE_SET}},
      {kind: 'standardize', params: {stripSalts: true, ignoreStereo: false}},
      {kind: 'alerts', params: {alerts: ALL_ALERTS}},
    ]},
];
export const CATEGORIES = ['Molecule design', 'Screening', 'Data preparation'];

export function instantiate(template) {
  return template.steps.map((step, i) => ({id: `${template.id}-${i}`, kind: step.kind, params: structuredClone(step.params)}));
}

// ---- helpers --------------------------------------------------------------

function withMol(rdkit, smiles, fn) {
  let mol = null;
  try { mol = rdkit.get_mol(smiles); } catch { mol = null; }
  if (!mol || !mol.is_valid()) { mol?.delete(); return null; }
  try { return fn(mol); } finally { mol.delete(); }
}
const fingerprint = (rdkit, smiles) => withMol(rdkit, smiles, mol => mol.get_morgan_fp(FP));
function tanimoto(a, b) {
  let shared = 0, union = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] === '1', y = b[i] === '1'; if (x && y) shared++; if (x || y) union++; }
  return union ? shared / union : 0;
}
function readList(text, origin) {
  return parseMoleculeList(text || '').map((r, i) => ({...r, id: `${origin}-${i + 1}`, origin}));
}
function ensureProperties(rdkit, records) {
  const missing = records.filter(r => !r.values);
  if (!missing.length) return records;
  const computed = new Map(computeProperties(rdkit, missing.map(r => ({input: r.smiles || r.input, name: r.id}))).map(r => [r.name, r]));
  return records.map(r => {
    if (r.values) return r;
    const c = computed.get(r.id);
    return c?.ok ? {...r, smiles: r.smiles || c.smiles, values: c.values, violations: c.violations} : r;
  });
}
const fmt = v => Number.isInteger(v) ? String(v) : v.toFixed(1);
// Normalised distance from the de novo property targets; smaller is closer.
const PROFILE_KEYS = {MW: ['mw', 100], LogP: ['logp', 1], TPSA: ['tpsa', 20], HBD: ['hbd', 1], HBA: ['hba', 2], RB: ['rotb', 2]};
export function profileTargets(steps) {
  const gen = steps.find(s => s.kind === 'generate');
  return (gen?.params.conditions || []).filter(c => c.goal === 'around' && PROFILE_KEYS[c.property] && c.target !== '' && Number.isFinite(Number(c.target)))
    .map(c => ({property: c.property, key: PROFILE_KEYS[c.property][0], scale: PROFILE_KEYS[c.property][1], target: Number(c.target)}));
}

// ---- steps ----------------------------------------------------------------

const STEPS = {
  input(records, params) {
    const out = readList(params.text, 'input');
    if (!out.length) throw new Error('Add at least one molecule.');
    return {records: out, dropped: []};
  },

  generate(records, params) {
    const edit = params.mode === 'edit';
    if (edit && !records[0]) throw new Error('Molecular editing needs a lead molecule from the step before.');
    const out = readList(params.candidates, 'manual');
    if (!out.length) throw new Error('Paste candidate molecules to continue.');
    return {records: out, dropped: [], source: 'manual', inCount: edit ? 1 : 0};
  },

  standardize(records, params, ctx) {
    const result = deduplicate(ctx.rdkit, records, {stripSalts: params.stripSalts, ignoreStereo: params.ignoreStereo});
    const out = result.unique.map(g => ({...g.members[0], smiles: g.key}));
    const dropped = [
      ...result.invalid.map(r => ({record: r, reason: 'Structure could not be parsed'})),
      ...result.duplicates.flatMap(g => g.members.slice(1).map(m => ({record: {...m, smiles: g.key}, reason: `Duplicate of ${g.members[0].name}`}))),
    ];
    return {records: out, dropped};
  },

  filter(records, params, ctx) {
    const withValues = ensureProperties(ctx.rdkit, records);
    const out = [], dropped = [];
    for (const r of withValues) {
      if (!r.values) { dropped.push({record: r, reason: 'Structure could not be parsed'}); continue; }
      const fails = [];
      if (r.violations > Number(params.maxViolations)) fails.push(`Rule of Five violations ${r.violations}`);
      if (r.values.tpsa > Number(params.maxTPSA)) fails.push(`TPSA ${fmt(r.values.tpsa)}`);
      if (r.values.rotb > Number(params.maxRotB)) fails.push(`Rotatable bonds ${r.values.rotb}`);
      if (fails.length) dropped.push({record: r, reason: fails.join(' · ')}); else out.push(r);
    }
    return {records: out, dropped};
  },

  alerts(records, params, ctx) {
    const active = ALERTS.filter(a => params.alerts.includes(a[0]));
    const queries = active.map(([id, label, smarts]) => ({label, qmol: ctx.rdkit.get_qmol(smarts)}));
    try {
      const out = [], dropped = [];
      for (const r of records) {
        const hits = withMol(ctx.rdkit, r.smiles || r.input, mol => queries.filter(q => {
          const m = JSON.parse(mol.get_substruct_match(q.qmol) || '{}');
          return Boolean(m.atoms?.length);
        }).map(q => q.label));
        if (hits === null) dropped.push({record: r, reason: 'Structure could not be parsed'});
        else if (hits.length) dropped.push({record: r, reason: `Contains: ${hits.join(', ')}`});
        else out.push(r);
      }
      return {records: out, dropped};
    } finally { queries.forEach(q => q.qmol.delete()); }
  },

  substructure(records, params, ctx) {
    let qmol = null;
    try { qmol = ctx.rdkit.get_qmol((params.smarts || '').trim()); } catch { qmol = null; }
    if (!params.smarts?.trim() || !qmol || !qmol.is_valid()) { qmol?.delete(); throw new Error('The pattern could not be read as SMARTS or SMILES.'); }
    try {
      const include = params.mode !== 'exclude', out = [], dropped = [];
      for (const r of records) {
        const hit = withMol(ctx.rdkit, r.smiles || r.input, mol => Boolean(JSON.parse(mol.get_substruct_match(qmol) || '{}').atoms?.length));
        if (hit === null) dropped.push({record: r, reason: 'Structure could not be parsed'});
        else if (hit === include) out.push(r);
        else dropped.push({record: r, reason: include ? 'Does not contain the pattern' : 'Contains the pattern'});
      }
      return {records: out, dropped};
    } finally { qmol.delete(); }
  },

  similarity(records, params, ctx) {
    const reference = params.fromInput ? ctx.inputRecords[0]?.input : params.reference;
    const refFp = reference ? fingerprint(ctx.rdkit, reference.trim()) : null;
    if (!refFp) throw new Error(params.fromInput ? 'The workflow input has no readable molecule to compare against.' : 'The reference molecule could not be read as SMILES.');
    const out = [], dropped = [];
    for (const r of records) {
      const fp = fingerprint(ctx.rdkit, r.smiles || r.input);
      if (!fp) { dropped.push({record: r, reason: 'Structure could not be parsed'}); continue; }
      const similarity = tanimoto(refFp, fp), next = {...r, similarity};
      if (similarity < Number(params.min)) dropped.push({record: next, reason: `Tanimoto ${similarity.toFixed(2)} below ${Number(params.min).toFixed(2)}`});
      else out.push(next);
    }
    return {records: out, dropped};
  },

  rank(records, params, ctx) {
    let scored = ensureProperties(ctx.rdkit, records);
    const targets = profileTargets(ctx.steps);
    const key = r => {
      if (params.by === 'similarity') return r.similarity ?? -1;
      if (params.by === 'profile') return r.values ? targets.reduce((sum, t) => sum + Math.abs(r.values[t.key] - t.target) / t.scale, 0) : Infinity;
      return r.values ? r.values[params.by] : NaN;
    };
    if (params.by === 'similarity' && scored.some(r => r.similarity === undefined)) throw new Error('Add a similarity step before ranking by similarity.');
    if (params.by === 'profile' && !targets.length) throw new Error('Set numeric property targets in the generation step to rank by profile.');
    scored = scored.map(r => ({...r, score: key(r)}));
    const dir = params.order === 'asc' ? 1 : -1;
    scored.sort((a, b) => {
      const fa = Number.isFinite(a.score), fb = Number.isFinite(b.score);
      if (fa !== fb) return fa ? -1 : 1;
      return (a.score - b.score) * dir || a.name.localeCompare(b.name);
    });
    const top = Math.max(1, Number(params.top) || 1);
    return {records: scored.slice(0, top).map((r, i) => ({...r, rank: i + 1})), dropped: scored.slice(top).map(r => ({record: r, reason: `Outside the top ${top}`}))};
  },
};

// Runs the steps in order. onStep is called after each step with its result so
// the page can fill the funnel as the run progresses. A failing step stops the
// run; later steps are reported as not run.
export async function runWorkflow(rdkit, steps, {onStep} = {}) {
  const ctx = {rdkit, steps, inputRecords: []};
  const results = [];
  let records = [];
  for (const step of steps) {
    const started = Date.now();
    try {
      const out = await STEPS[step.kind](records, step.params, ctx);
      const result = {id: step.id, kind: step.kind, status: 'done', inCount: out.inCount ?? records.length, outCount: out.records.length, records: out.records, dropped: out.dropped, source: out.source, ms: Date.now() - started};
      if (step.kind === 'input') ctx.inputRecords = out.records;
      results.push(result); onStep?.(result, results);
      records = out.records;
    } catch (error) {
      results.push({id: step.id, kind: step.kind, status: 'error', error: error.message, inCount: records.length, outCount: 0, records: [], dropped: []});
      onStep?.(results.at(-1), results);
      break;
    }
  }
  return results;
}

// ---- saving ---------------------------------------------------------------

export function serialiseWorkflow(templateId, steps) {
  return {format: WORKFLOW_FORMAT, version: WORKFLOW_VERSION, template: templateId, steps: steps.map(s => ({kind: s.kind, params: s.params}))};
}
export function parseWorkflow(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not valid JSON.'); }
  if (data?.format !== WORKFLOW_FORMAT || data.version !== WORKFLOW_VERSION) throw new Error('This file is not a workflow saved by this platform.');
  const template = TEMPLATES.find(t => t.id === data.template);
  if (!template) throw new Error('This workflow uses a template this platform does not have.');
  if (!Array.isArray(data.steps) || data.steps.length !== template.steps.length || data.steps.some((s, i) => s.kind !== template.steps[i].kind))
    throw new Error('The steps in this file do not match its template.');
  return {template, steps: data.steps.map((s, i) => ({id: `${template.id}-${i}`, kind: s.kind, params: {...template.steps[i].params, ...s.params}}))};
}
