import {MOSA_GOALS} from '../science/js/mosaGoals.js';
import {datasetStore,makeDataset} from './datasetStore.js';

export const MOSA_EDIT_PRESETS = new Set(MOSA_GOALS.filter(goal=>goal.needsSource).map(goal=>goal.id));

export function canEditDiffusionCandidate(agent) {
 const tools=agent.tools||[];
 return tools.includes('model:rl-diffusion')&&tools.includes('model:mosa');
}

export async function saveMosaHandoff(panel,row,store=datasetStore) {
 if(!row.smiles?.trim()||!Number.isInteger(row.index))throw new Error('Choose a valid RL-Diffusion candidate.');
 const runId=String(panel.result.runId||panel.callId||'');
 const index=row.index;
 const id=runId?`ds-mosa-${encodeURIComponent(`${panel.result.source}:${runId}:${index}`)}`:undefined;
 const saved=id&&await store.load(id);
 const meta=saved?.content?.rows?.[0]?.structure===row.smiles?saved.meta:await store.save(makeDataset({
  id:saved?undefined:id,
  name:`RL-Diffusion${runId?' '+runId.slice(-8):''} · #${index}`,
  kind:'molecules',origin:'job',source:{filename:runId},
  fields:['structure','name','source_model','source_run','source_candidate'],
  mapping:{structure:'structure',name:'name',values:[]},
  rows:[{structure:row.smiles,name:`#${index}`,source_model:'rl-diffusion',source_run:runId,source_candidate:index}],
 }));
 return {meta,handoff:{datasetId:meta.id,row:1,runId,index,smiles:row.smiles}};
}

export function mosaHandoffInput(input,handoff) {
 return {...input,source_smiles:handoff.smiles,dataset_id:handoff.datasetId,dataset_row:handoff.row};
}
