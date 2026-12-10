import {analyzeMolecule} from './chemistry.js';
export const MORGAN_OPTIONS=Object.freeze({radius:2,nBits:2048,useChirality:false});
export function compareMolecules(rdkit,left,right) {
  const molecules=[left,right].map(raw=>analyzeMolecule(rdkit,raw));
  const invalid=molecules.findIndex(m=>!m.ok);
  if(invalid>=0)return {ok:false,index:invalid,error:molecules[invalid].error};
  const fingerprints=[left,right].map(raw=>{
    const mol=rdkit.get_mol(raw.trim());
    try{return mol.get_morgan_fp(JSON.stringify(MORGAN_OPTIONS));}finally{mol.delete();}
  });
  if(fingerprints.some(fp=>fp.length!==MORGAN_OPTIONS.nBits||/[^01]/.test(fp)))throw new Error('Fingerprint calculation failed.');
  let shared=0,union=0;
  for(let i=0;i<MORGAN_OPTIONS.nBits;i++){const a=fingerprints[0][i]==='1',b=fingerprints[1][i]==='1';if(a&&b)shared++;if(a||b)union++;}
  if(!union)return {ok:false,error:'These inputs have no fingerprint bits to compare.'};
  return {ok:true,molecules,score:shared/union,shared,union,options:MORGAN_OPTIONS,version:rdkit.version()};
}
