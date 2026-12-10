import React, {createContext, useContext, useEffect, useMemo, useState} from 'react';
import {translate} from './translate';

const LocaleContext = createContext(null);
export function LocaleProvider({children}) {
  const [language,setLanguage]=useState(()=>{
    try {const saved=localStorage.getItem('hu-language');return saved==='zh'||saved==='en'?saved:'en';}catch{return 'en';}
  });
  useEffect(()=>{
    document.documentElement.lang=language==='zh'?'zh-CN':'en';
    document.title=language==='zh'?'HU LAB · 研究模型平台':'HU LAB · Research Hub';
    try{localStorage.setItem('hu-language',language);}catch{/* The UI still switches if storage is unavailable. */}
  },[language]);
  const value=useMemo(()=>({language,setLanguage,t:value=>translate(value,language)}),[language]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}
export const useLocale=()=>useContext(LocaleContext);
export function LanguageSwitcher({compact=false}){
  const {language,setLanguage,t}=useLocale();
  if(compact){
    const next=language==='zh'?'en':'zh';
    const label=next==='en'?'Switch to English':'切换为中文';
    return <button type="button" className="language-switch-compact" aria-label={label} title={label}
      onClick={()=>setLanguage(next)}>{language==='zh'?'中':'EN'}</button>;
  }
  return <div className="language-switch" role="group" aria-label={t('Language')}>
    <button type="button" lang="zh-CN" aria-label="切换为中文" aria-pressed={language==='zh'} onClick={()=>setLanguage('zh')}>中</button>
    <button type="button" lang="en" aria-label="Switch to English" aria-pressed={language==='en'} onClick={()=>setLanguage('en')}>EN</button>
  </div>;
}
