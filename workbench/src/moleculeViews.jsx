// Shared pieces of the model result views (MosaResult.jsx, RLDiffusionResult.jsx):
// drawing a structure with RDKit, reading its descriptors, the 3D viewer and the
// small download helpers. The views themselves stay per model.
import React,{memo,useEffect,useMemo,useRef,useState} from 'react';
import {loadRDKit,load3DMol} from './structureRuntime';
import {depict,computeProperties} from '../science/js/toolChemistry';

// Drawn on white cards, so dark bonds and the usual element colours.
export const DRAW_LIGHT={width:300,height:210,bondLineWidth:1.7,atomColourPalette:{0:[.16,.18,.22],6:[.16,.18,.22],7:[.13,.35,.78],8:[.80,.17,.17],9:[.05,.55,.40],15:[.85,.45,.05],16:[.72,.55,.08],17:[.05,.55,.40],35:[.55,.30,.15],53:[.45,.20,.60]}};
export const svgSource=svg=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
export const saveFile=(data,name,type)=>{const url=URL.createObjectURL(new Blob([data],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
export const round=(value,digits=2)=>typeof value==='number'&&Number.isFinite(value)?(Number.isInteger(value)?String(value):value.toFixed(digits)):'—';

/** Draws every molecule once RDKit is ready and reads the descriptors RDKit can give. */
export function useMolecules(molecules){
 const key=molecules.map(row=>row.smiles).join('\n');
 const [rdkit,setRDKit]=useState(null),[failed,setFailed]=useState(false),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!molecules.length||rdkit)return;
  let active=true;setFailed(false);
  loadRDKit().then(runtime=>{if(active)setRDKit(runtime);}).catch(()=>{if(active)setFailed(true);});
  return()=>{active=false;};
 },[molecules.length,attempt,rdkit]);
 const rows=useMemo(()=>molecules.map(row=>{
  if(!rdkit)return {...row,svg:null,values:null};
  let svg=null,values=null;
  try{svg=depict(rdkit,row.smiles,DRAW_LIGHT);}catch{/* keep the SMILES even when it cannot be drawn */}
  try{const [record]=computeProperties(rdkit,[{input:row.smiles,name:String(row.index)}]);values=record?.ok?record.values:null;}catch{/* descriptors are optional */}
  return {...row,svg,values};
 }),[key,rdkit]);// eslint-disable-line react-hooks/exhaustive-deps
 return {rows,rdkit,failed,drawing:!rdkit&&!failed,retry:()=>{setFailed(false);setAttempt(value=>value+1);}};
}

/** The descriptors of one molecule, for comparing a result against a starting molecule. */
export function useProperties(smiles,rdkit){
 return useMemo(()=>{
  if(!rdkit||!smiles)return null;
  try{const [record]=computeProperties(rdkit,[{input:smiles,name:'source'}]);return record?.ok?record.values:null;}catch{return null;}
 },[smiles,rdkit]);
}

export const StructureImage=memo(function StructureImage({svg,alt,state}){
 return <span className="mr-art">{svg?<img src={svgSource(svg)} alt={alt}/>:<span role="status">{state}</span>}</span>;
});

/** 3Dmol viewer for one molecule's coordinates (a MOL/SDF block). */
export function Molecule3D({molblock,label}){
 const host=useRef(null),viewer=useRef(null);
 const [error,setError]=useState('');
 useEffect(()=>{
  let active=true;
  load3DMol().then(lib=>{
   if(!active||!host.current||!lib)return;
   viewer.current?.clear?.();
   const view=lib.createViewer(host.current,{backgroundColor:'white'});
   viewer.current=view;
   view.addModel(molblock,'sdf');
   view.setStyle({},{stick:{radius:0.14},sphere:{scale:0.22}});
   view.zoomTo();view.render();
  }).catch(()=>{if(active)setError('3D');});
  return()=>{active=false;try{viewer.current?.clear?.();}catch{/* the viewer is gone with the node */}};
 },[molblock]);
 return <div className="mr-3d" ref={host} role="img" aria-label={label}>{error&&<span>{error}</span>}</div>;
}
