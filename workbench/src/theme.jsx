import React,{useEffect,useState} from 'react';
import {PlatformIcon} from './PlatformIcon';
import {useLocale} from './i18n';

import {initialTheme} from './themePreference.js';
export {initialTheme} from './themePreference.js';
export function applyTheme(theme){
 document.documentElement.dataset.theme=theme;
 document.documentElement.style.colorScheme=theme;
 document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#0b1821':'#ffffff');
}
export function ThemeSwitcher(){
 const {t}=useLocale();const [theme,setTheme]=useState(()=>document.documentElement.dataset.theme||initialTheme());
 useEffect(()=>{applyTheme(theme);try{localStorage.setItem('hu-theme',theme);}catch{/* Theme still switches without storage. */}},[theme]);
 const next=theme==='dark'?'light':'dark';
 const label=next==='light'?'Switch to light mode':'Switch to dark mode';
 return <button type="button" className="theme-switch" aria-label={t(label)} title={t(label)} onClick={()=>setTheme(next)}>{theme==='dark'?<PlatformIcon name="Sun" size={17}/>:<PlatformIcon name="Moon" size={17}/>}</button>;
}
