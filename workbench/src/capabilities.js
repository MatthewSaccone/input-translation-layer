// Explore by capability: every model, tool and workflow placed under what it
// helps with, the way a discovery project moves from design to data clean-up.
import {researchModels} from '../science/js/modelCatalog.js';
import {applications} from './applicationCatalog.js';
import {TEMPLATES} from '../science/js/workflowEngine.js';
import {datasets} from '../science/js/datasetCatalog.js';

export const CAPABILITIES = [
  {id: 'design', name: 'Molecule design', icon: 'Atom', summary: 'Generate new molecules or edit a lead towards target properties.'},
  {id: 'screening', name: 'Virtual screening', icon: 'Zoom', summary: 'Narrow a library down by similarity, substructure and scaffolds.'},
  {id: 'properties', name: 'Properties & drug-likeness', icon: 'ChartBar', summary: 'Calculate descriptors, check structures and apply drug-likeness rules.'},
  {id: 'representations', name: 'Molecular representations', icon: 'Puzzle', summary: 'Turn molecules into embeddings for downstream models.'},
  {id: 'structures', name: 'Structure viewing', icon: 'Cube', summary: 'Look at molecules, proteins and complexes in 2D and 3D.'},
  {id: 'data', name: 'Data preparation', icon: 'Database', summary: 'Convert formats, remove duplicates and clean a dataset before modelling.'},
];

const MODEL_TASK = {
  'Molecule design': 'design', 'Molecular generation & editing': 'design',
  'Virtual screening': 'screening', 'Property prediction': 'properties', 'Representations': 'representations',
};
const APP_CAP = {
  similarity: 'screening', substructure: 'screening',
  properties: 'properties', validation: 'properties',
  'molecule-render': 'structures', 'protein-render': 'structures', 'complex-render': 'structures', builtin: 'structures',
  conversion: 'data', deduplication: 'data',
};
const WORKFLOW_CAP = {
  'lead-optimisation': 'design', 'lower-lipophilicity': 'design', 'de-novo': 'design',
  'library-triage': 'screening', 'analogue-search': 'screening', 'scaffold-filter': 'screening',
  'drug-likeness': 'properties', 'dataset-cleanup': 'data', 'reactive-groups': 'data',
};

export function capabilityItems() {
  const items = [
    ...[...researchModels].sort((a, b) => Number(b.local) - Number(a.local)).map(m => ({kind: 'model', id: m.id, cap: MODEL_TASK[m.task], model: m})),
    ...applications.filter(a => a.route).map(a => ({kind: 'app', id: a.id, cap: APP_CAP[a.id], app: a})),
    ...TEMPLATES.map(w => ({kind: 'workflow', id: w.id, cap: WORKFLOW_CAP[w.id], workflow: w})),
    ...datasets.map(d => ({kind: 'dataset', id: d.id, cap: d.cap, dataset: d})),
  ];
  return CAPABILITIES.map(c => ({...c, items: items.filter(i => i.cap === c.id)}));
}

// Anything not placed above, so a new model or tool cannot silently disappear.
export function unplaced() {
  return [
    ...researchModels.filter(m => !MODEL_TASK[m.task]).map(m => 'model:' + m.id),
    ...applications.filter(a => a.route && !APP_CAP[a.id]).map(a => 'app:' + a.id),
    ...TEMPLATES.filter(w => !WORKFLOW_CAP[w.id]).map(w => 'workflow:' + w.id),
    ...datasets.filter(d => !CAPABILITIES.some(c => c.id === d.cap)).map(d => 'dataset:' + d.id),
  ];
}
