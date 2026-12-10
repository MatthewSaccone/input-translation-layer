import React,{useEffect,useRef,useState} from 'react';
import {useApp,Button,Icon} from './App';
import {useLocale} from './i18n';
import {StructureCatalog} from './StructureCatalog';
import {loadRDKit} from './structureRuntime';
import {compareMolecules} from '../science/js/molecularSimilarity';
import './structure.css';

export function SimilarityApp({embedded=false}){
 const {t}=useLocale(),{navigate}=useApp();
 const [inputs,setInputs]=useState(embedded?['CC(=O)Oc1ccccc1C(=O)O','OC(=O)c1ccccc1O']:['','']),[names,setNames]=useState(embedded?['Aspirin','Salicylic acid']:['','']),[result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[picker,setPicker]=useState(null);
 const revision=useRef(0);
 useEffect(()=>{if(embedded)compare();return()=>{revision.current++;};},[]);
 function update(index,value,name=''){revision.current++;setInputs(old=>old.map((x,i)=>i===index?value:x));setNames(old=>old.map((x,i)=>i===index?name:x));setResult(null);setError('');setBusy(false);}
 async function compare(){const request=++revision.current;setBusy(true);setResult(null);setError('');try{const next=compareMolecules(await loadRDKit(),...inputs);if(request!==revision.current)return;if(next.ok)setResult(next);else setError(`${next.index===undefined?'':t(next.index===0?'Molecule A':'Molecule B')+' · '}${t(next.error)}`);}catch{if(request===revision.current)setError(t('Fingerprint calculation failed.'));}finally{if(request===revision.current)setBusy(false);}}
 return <div className={embedded?'similarity-page embedded':'hub-page similarity-page'}>{!embedded&&<><button className="text-button accent" onClick={()=>navigate('apps')}>← {t('Applications')}</button><div className="utility-heading"><h1>{t('Tanimoto similarity')}</h1><p>{t('Compare the molecular fingerprints of two structures.')}</p></div></>}
 <div className="similarity-inputs">{inputs.map((input,index)=><section key={index} className="similarity-molecule"><header><h2>{t(index===0?'Molecule A':'Molecule B')}</h2><Button icon="Database" onClick={()=>setPicker(index)}>{t('Choose from library')}</Button></header><label className="field"><span>SMILES{names[index]?` · ${names[index]}`:''}</span><textarea aria-label={`${t(index===0?'Molecule A':'Molecule B')} SMILES`} value={input} placeholder={t('Paste a SMILES string')} spellCheck="false" onChange={event=>update(index,event.target.value)}/></label><div className="similarity-preview">{result?<img src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.molecules[index].svg)}`} alt={`${t(index===0?'Molecule A':'Molecule B')} ${t('2D structure')}`}/>:<><Icon name="Atom" size={36}/><span>{t('A 2D preview appears after comparison.')}</span></>}</div>{result&&<div className="similarity-molecule-meta"><span>{result.molecules[index].formula}</span><span>{result.molecules[index].descriptors.amw.toFixed(2)} g/mol</span></div>}</section>)}</div>
 <div className="similarity-run"><span>{t('Morgan fingerprint · radius 2 · 2,048 bits · chirality off')}</span><Button primary icon="LayersIntersect" disabled={busy||inputs.some(x=>!x.trim())} onClick={compare}>{t(busy?'Calculating…':'Compare molecules')}</Button></div>
 {error&&<p className="structure-error" role="alert">{error}</p>}
 {result&&<section className="similarity-result" aria-label={t('Comparison result')} aria-live="polite"><div><span>{t('Tanimoto similarity')}</span><strong>{result.score.toFixed(4)}</strong><meter min="0" max="1" value={result.score} aria-label={t('Tanimoto similarity')}/></div><div><p>{t('Shared on-bits')} <b>{result.shared}</b> / {t('Union on-bits')} <b>{result.union}</b></p><p>{t('Similarity measures fingerprint overlap, not biological activity or 3D shape. A score of 1 does not prove molecular identity.')}</p><small>RDKit {result.version} · {t('Original structures retained; no salt stripping or tautomer normalization.')}</small></div></section>}
 {picker!==null&&<StructureCatalog moleculesOnly onSelect={(entry,raw)=>{update(picker,raw,entry.name);setPicker(null);}} close={()=>setPicker(null)}/>}
 </div>;
}
