import packages from '../science/js/builtinDatasets.json' with {type:'json'};
import {parseTable,guessMapping} from './datasetImport.js';
import {makeDataset,datasetStore,datasetsAreTemporary} from './datasetStore.js';

export const builtinPackage = id => Object.hasOwn(packages,id) ? packages[id] : null;
export const builtinId = id => 'builtin:'+id;
export const builtinName = (pkg,zh) => pkg.name + (pkg.subset ? (zh?'（5,000 行子集）':' (5,000-row subset)') : '');

export async function readBuiltin(id) {
  const pkg=builtinPackage(id);
  if(!pkg)throw new Error('Unknown built-in dataset.');
  const native=globalThis.window?.webkit?.messageHandlers?.hulabResources;
  // The desktop bridge verifies the same digest before returning the CSV.
  if(native)return native.postMessage({action:'readBuiltinDataset',id});
  const response=await fetch('/builtin-datasets/'+encodeURIComponent(id)+'.csv');
  if(!response.ok)throw new Error('Dataset download failed: '+response.status);
  const bytes=new Uint8Array(await response.arrayBuffer());
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  const hash=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  if(hash!==pkg.sha256)throw new Error('Dataset checksum mismatch: '+pkg.name);
  return new TextDecoder().decode(bytes);
}

export async function loadBuiltinRecord(id,zh=true) {
  const pkg=builtinPackage(id);
  const text=await readBuiltin(id);
  const {rows,fields}=parseTable(text,pkg.rows);
  if(rows.length!==pkg.rows||!fields.includes(pkg.structure))throw new Error('Invalid dataset: '+pkg.name);
  const mapping=guessMapping(fields,rows);
  mapping.structure=pkg.structure;
  mapping.name=fields.find(f=>['zinc_id','Compound ID','CMPD_CHEMBLID','CID','iupac','mol_id','name'].includes(f))||mapping.name;
  mapping.values=mapping.values.filter(f=>f!==mapping.name&&f!==mapping.structure);
  const record=makeDataset({id:builtinId(id),name:builtinName(pkg,zh),kind:'measurements',fields,rows,mapping,
    origin:'builtin',source:{filename:id+'.csv',bytes:pkg.bytes}});
  Object.assign(record.meta.source,{packageId:id,sha256:pkg.sha256,url:pkg.source});
  return record;
}

export async function installBuiltin(id,zh=true) {
  const pkg=builtinPackage(id);
  const previous=await datasetStore.load(builtinId(id));
  if(previous?.meta.source.sha256===pkg.sha256&&!datasetsAreTemporary())return previous.meta;
  const record=await loadBuiltinRecord(id,zh);
  await datasetStore.save(record);
  if(datasetsAreTemporary())throw new Error(zh?'本机存储不可用，数据只在本次会话中可用。':'Local storage is unavailable. Data is available for this session only.');
  return record.meta;
}
