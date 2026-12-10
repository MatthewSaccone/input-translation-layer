// One shape for a model run's molecules, whatever produced it: the Demo tab's
// simulation, a run on this Mac, or a Compute Canada job fetched back. The result
// views (src/MosaResult.jsx, src/RLDiffusionResult.jsx) read only this shape, so a
// new runner or a new source does not change them — add an adapter here instead.
import {modelManifest} from './modelRegistry.js';
import {demoConformer} from './demoConformers.js';

const NUMBER_KEYS=new Set(['index','sample','sampleIndex','batch']);
const text=value=>typeof value==='string'?value.trim():'';

/** Everything numeric a runner reported for one molecule (qed, sas, score, …). */
function metricsOf(row){
 const out={};
 for (const [key,value] of Object.entries(row||{})) {
  if (NUMBER_KEYS.has(key)||typeof value!=='number'||!Number.isFinite(value)) continue;
  out[key]=value;
 }
 return out;
}

function moleculeRows(raw){
 const output=raw?.output||raw||{};
 const rows=output.molecules||output.candidates||raw?.candidates||raw?.molecules;
 return Array.isArray(rows)?rows:[];
}

/**
 * @param {string} modelId
 * @param {object} raw     A demo result, a run result from the app bridge, or a job result.
 * @param {{source?:'demo'|'local'|'cluster', request?:object, runId?:string}} [context]
 * @returns {null|{model,modelName,source,runId,params,targets,request,molecules,note,raw}}
 */
export function normalizeModelResult(modelId, raw, context = {}) {
 const rows=moleculeRows(raw);

 const manifest=modelManifest(modelId);
 const output=raw?.output||raw||{};
 const request=context.request||raw?.request||null;
 const params=request?.parameters||raw?.parameters||raw?.input||{};
 const source=context.source||(raw?.execution==='ui-simulation'?'demo':raw?.job?'cluster':'local');
 const molecules=[];
 rows.forEach((row,position)=>{
  const smiles=text(row?.smiles);
  if(!smiles)return;
  const molblock=text(row.molblock)||text(row.sdf)||(source==='demo'?demoConformer(smiles):'')||'';
  molecules.push({index:Number.isFinite(row.index)?row.index:molecules.length+1,
   ...(modelId==='rl-diffusion'?{sampleIndex:row.sampleIndex??row.index??position}:{}),
   label:text(row.label)||text(row.condition_id)||text(row.name)||'',
   smiles, plan:text(row.plan), molblock, metrics:metricsOf(row)});
 });
 if(!molecules.length)return null;
 return {model:modelId, modelName:manifest?.name||modelId, source,
  runId:context.runId||text(raw?.job)||text(raw?.runId)||'',
  params, targets:output.targets||{}, conditions:output.conditions||[], sourceMolecule:text(output.source)==='<EMPTY>'?'':text(output.source),
  request, molecules, requested:Number(output.requested)||molecules.length, note:text(raw?.note), raw};
}

/** True when this model's result is worth opening in a result view. */
export const hasMoleculeResult=(modelId,raw)=>moleculeRows(raw).some(row=>text(row?.smiles));

// The runner writes only valid samples to the SDF. Its zero-based sample_index
// identifies the original attempt, including when several attempts have the same SMILES.
export function diffusionConformers(sdf) {
 const conformers=new Map();
 for(const record of sdf.replace(/\r\n/g,'\n').split(/^\$\$\$\$[ \t]*\n?/m)){
  const index=record.match(/^>\s*<sample_index>[^\n]*\n(\d+)$/m);
  const smiles=record.match(/^>\s*<SMILES>[^\n]*\n([^\n]+)/m);
  const end=record.indexOf('\nM  END');
  if(!index||!smiles||end<0)continue;
  const molblock=record.slice(0,end+7);
  if(!molblock.split('\n')[1]?.includes('3D'))continue;
  conformers.set(Number(index[1]),{smiles:smiles[1].trim(),molblock});
 }
 return conformers;
}
