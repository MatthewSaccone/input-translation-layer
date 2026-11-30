// Reference catalog entries are not execution capabilities. Only the existing two adapters are integrated.
export const models = [
 {id:'mac-amp',name:'MAC-AMP',category:'Molecule design',detail:'Peptide design · ICLR 2026',status:'Review preview',available:true,href:'/assistant.html?model=mac-amp'},
 {id:'rl-diffusion',name:'RL-Diffusion',category:'Molecule design',detail:'Molecule design · NeurIPS 2025',status:'Review preview',available:true,href:'/assistant.html?model=rl-diffusion'},
 {id:'mosa',name:'MOSA',category:'Molecular generation & editing',detail:'Molecular Subspace Assembly',status:'Planned'},
 {id:'rep-zihao-2025',name:'rep-zihao-2025',category:'Representations',detail:'Zihao · ICLR 2025',status:'Planned'},
 {id:'rep-gen-2025',name:'rep-gen-2025',category:'Representations',detail:'Gen · ICLR 2025',status:'Planned'},
 {id:'screen-yan-2026',name:'screen-yan-2026',category:'Virtual screening',detail:'Yan · 2026+',status:'Planned'},
 {id:'screen-sugit-2026',name:'screen-sugit-2026',category:'Virtual screening',detail:'Sugit · 2026+',status:'Planned'},
 {id:'property-yan-2025',name:'property-yan-2025',category:'Property prediction',detail:'Yan · 2025',status:'Planned'},
 {id:'property-yan-2026',name:'property-yan-2026',category:'Property prediction',detail:'Yan · 2026',status:'Planned'},
];
export const apps = [
 ['molecule-render','Small-molecule renderer','Visualization','Inspect SMILES and 2D structures or imported coordinates.','SMILES · 2D / 3D'],
 ['protein-render','Protein renderer','Visualization','Explore protein ribbons, chains and atomic coordinates.','PDB · mmCIF'],
 ['validation','RDKit validation','Analysis','Review molecular syntax, valence and stereochemistry.','RDKit · SMILES'],
 ['similarity','Tanimoto similarity','Analysis','Compare molecular representations and fingerprints.','Morgan · Tanimoto'],
 ['complex-render','Complex renderer','Visualization','View proteins and bound ligands together.','Protein–ligand · PDB'],
 ['builtin','Built-in structure library','Data tools','Browse a catalog of molecules, proteins and complexes.','Structure library'],
 ['properties','Molecular properties','Analysis','Inspect molecular descriptors.','Descriptors'],
 ['conversion','Structure format converter','Data tools','Convert molecular representation formats.','SMILES · SDF'],
 ['substructure','Substructure search','Analysis','Inspect fragment matching in a collection.','SMARTS'],
 ['deduplication','Molecule deduplication','Data tools','Review duplicate structures in a collection.','Batch'],
].map(([id,name,category,detail,tags])=>({id,name,category,detail,tags,status:'Planned',cover:`/design-assets/${id}-v2.webp`}));
apps.unshift({id:'assistant',name:'Research assistant',category:'Research tools',detail:'Translate and validate requests with the existing local agent workspace.',tags:'Translation · Review',status:'Available',available:true,href:'/assistant.html'});
apps.push({id:'review',name:'Local job review',category:'Research tools',detail:'Inspect persistent mock jobs, event history and registered resource metadata.',tags:'SQLite · Review',status:'Available',available:true,href:'/review.html'});
export const workflows = [
 {id:'review-flow',name:'Request review',category:'Research workflow',detail:'Interpret → validate → inspect adapter preview → approve mock job.',steps:4,status:'Review only',available:true,href:'/assistant.html'},
 ...[
 ['lead','Lead optimisation','Molecule design','Planned lead design and candidate review.',7],['lipophilicity','Lower lipophilicity','Molecule design','Planned molecular editing workflow.',6],['de-novo','De novo design','Molecule design','Planned molecular design workflow.',5],['triage','Library triage','Screening','Planned compound library review.',6],['analogue','Analogue search','Screening','Planned similarity-based search.',4],['scaffold','Scaffold filter','Screening','Planned structure filtering.',5],['drug-likeness','Drug-likeness check','Screening','Planned descriptor review.',4],['cleanup','Dataset cleanup','Data preparation','Planned dataset preparation.',4],['reactive','Reactive group screen','Data preparation','Planned structure review.',4],
 ].map(([id,name,category,detail,steps])=>({id,name,category,detail,steps,status:'Planned'}))
];
export const collections={models,apps,workflows};
export const categories=items=>['All',...new Set(items.map(x=>x.category))];
export function filterItems(items,{query='',category='All',availableOnly=false}={}){const q=query.trim().toLowerCase();return items.filter(x=>(category==='All'||x.category===category)&&(!availableOnly||x.available===true)&&`${x.name} ${x.category} ${x.detail} ${x.tags??''}`.toLowerCase().includes(q));}
export function readSaved(storage,kind){try{const values=JSON.parse(storage.getItem(`hu-local-saved-${kind}`)||'[]');return Array.isArray(values)?values.filter(x=>typeof x==='string'&&collections[kind]?.some(y=>y.id===x)):[];}catch{return [];}}
export function toggleSaved(storage,kind,id){if(!collections[kind]?.some(x=>x.id===id))throw Error('Unknown catalog entry');const before=readSaved(storage,kind);const next=before.includes(id)?before.filter(x=>x!==id):[...before,id];storage.setItem(`hu-local-saved-${kind}`,JSON.stringify(next));return next;}
