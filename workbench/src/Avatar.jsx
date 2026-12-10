import React from 'react';
import tool from './assets/resource-avatars/tool-precision-pipette-256.webp';
import model from './assets/resource-avatars/model-molecular-lattice-256.webp';
import workflow from './assets/resource-avatars/workflow-branching-nodes-256.webp';
import dataset from './assets/resource-avatars/dataset-specimen-slides-256.webp';
import {RESOURCE_ART} from './resourceAvatarArt';
import './avatar.css';

const DEFAULT_ART={app:tool,model,workflow,dataset};

function DatasetFallback({id,size,className}){
 let hash=0;
 for(let i=0;i<id.length;i++) hash=(Math.imul(hash,31)+id.charCodeAt(i))>>>0;
 // Mix the bits so IDs that differ by one character get different artwork.
 hash=Math.imul(hash^(hash>>>16),0x85ebca6b);
 hash=Math.imul(hash^(hash>>>13),0xc2b2ae35);
 hash=(hash^(hash>>>16))>>>0;
 const hue=hash%360;
 const turn=(hash>>>9)%31-15;
 const marks=Array.from({length:6},(_,i)=>(hash>>>(15+i*2))&3);

 return <svg className={className} width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
  <rect width="48" height="48" fill={`hsl(${hue} 36% 30%)`}/>
  <g transform={`rotate(${turn} 24 24)`}>
   <rect x="9" y="11" width="30" height="27" rx="5" fill="#172127" opacity=".35"/>
   <rect x="8" y="9" width="30" height="27" rx="5" fill={`hsl(${hue} 33% 82%)`}/>
   {marks.map((mark,i)=><rect key={i} x={12+(i%3)*8} y={14+Math.floor(i/3)*10} width="6" height={5+mark} rx="2"
    fill={mark%2 ? `hsl(${hue} 40% 45%)` : `hsl(${(hue+45)%360} 50% 63%)`}/>)}
  </g>
 </svg>;
}

export function ResourceAvatar({kind,id,size=44,className=''}){
 const variants=RESOURCE_ART[kind];
 const art=variants && Object.hasOwn(variants,id) ? variants[id] : undefined;
 const avatarClass=`resource-avatar ${className}`;
 if(kind==='dataset' && id && !art) return <DatasetFallback id={id} size={size} className={avatarClass}/>;
 return <img className={avatarClass} src={art || DEFAULT_ART[kind]} width={size} height={size} alt="" loading="lazy"/>;
}
