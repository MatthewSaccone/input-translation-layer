import React,{useId} from 'react';
import {iconAssetPath,iconLayers} from './platformIcons';
import navigationHome from '../public/assets/icons/v1/nav-home-v3.png';
import navigationResources from '../public/assets/icons/v1/nav-resources-v3.png';
import navigationRepository from '../public/assets/icons/v1/nav-repository-v3.png';
import navigationBuild from '../public/assets/icons/v1/nav-build-v3.png';
import messagePlus from '../public/assets/icons/v1/message-plus.png';

const BUNDLED_ART={
 'nav-home-v3':navigationHome,
 'nav-resources-v3':navigationResources,
 'nav-repository-v3':navigationRepository,
 'nav-build-v3':navigationBuild,
 'message-plus':messagePlus,
};

// Hollow frames need optical compensation when reduced to toolbar sizes.
const HOLLOW_GLYPHS=new Set(['grid-v2','dashboard-v2','square','file','folder','desktop','circle','book']);

// The SVG is a layout/accessibility wrapper, not vector substitute artwork:
// its alpha masks are the original generated PNG silhouettes. currentColor
// preserves selected, disabled, success and warning colours throughout the UI.
export function PlatformIcon({name,size=19,className='',style,stroke,strokeWidth,...props}){
 const maskId='hu-icon-'+useId().replace(/[^a-zA-Z0-9_-]/g,'');
 const toneId=maskId+'-tone';
 const frameId=maskId+'-frame';
 const layers=iconLayers(name);
 return <svg width={size} height={size} viewBox="0 0 160 160" fill="none" className={`platform-icon ${className}`.trim()} style={{flexShrink:0,verticalAlign:'middle',...style}} aria-hidden={props['aria-label']?undefined:true} {...props}>
  <defs>
   <filter id={toneId} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
    <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -.6 -.6 -.6 0 1.7" result="tone"/>
    <feComposite in="tone" in2="SourceAlpha" operator="in"/>
   </filter>
   <filter id={frameId} x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB">
    <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -.6 -.6 -.6 0 1.7" result="tone"/>
    <feComposite in="tone" in2="SourceAlpha" operator="in"/>
    <feMorphology operator="dilate" radius={size<=24?2.5:1}/>
   </filter>
   <mask id={maskId} x="0" y="0" width="160" height="160" maskUnits="userSpaceOnUse" style={{maskType:'alpha'}}>
    {layers.map((layer,index)=>{const x=layer.x||0,y=layer.y||0,s=layer.size||160,cx=x+s/2,cy=y+s/2;const transform=[layer.rotate?`rotate(${layer.rotate} ${cx} ${cy})`:'',layer.flipX?`translate(${2*cx} 0) scale(-1 1)`:''].filter(Boolean).join(' ');return <image key={index} href={BUNDLED_ART[layer.glyph]||`${import.meta.env.BASE_URL}${iconAssetPath(layer.glyph)}`} x={x} y={y} width={s} height={s} transform={transform||undefined} filter={`url(#${HOLLOW_GLYPHS.has(layer.glyph)?frameId:toneId})`}/>;})}
   </mask>
  </defs>
  <rect width="160" height="160" fill="currentColor" mask={`url(#${maskId})`}/>
 </svg>;
}
