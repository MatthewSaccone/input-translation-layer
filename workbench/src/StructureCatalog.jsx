import React, {useEffect, useMemo, useRef, useState} from 'react';
import {useLocale} from './i18n';
import {Button, Icon, IconButton} from './App';
import {PlatformDialog} from './PlatformDialog';
import {CATALOG_PAGE_SIZE, STRUCTURE_KINDS, filterStructures, loadStructureCatalog, readCatalogStructure} from '../science/js/structureCatalogData';

export function StructureCatalog({onSelect, close, moleculesOnly=false, onlyKind=null}) {
  const {t,language}=useLocale();
  const only=moleculesOnly?'molecule':onlyKind;
  const [catalog,setCatalog]=useState(null),[error,setError]=useState(''),[query,setQuery]=useState(''),[kind,setKind]=useState(only||'all'),[page,setPage]=useState(0),[loading,setLoading]=useState(null),[retry,setRetry]=useState(0);
  const request=useRef(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  useEffect(()=>{let active=true;setError('');loadStructureCatalog().then(data=>{if(active)setCatalog(data);}).catch(()=>{if(active)setError('The built-in library could not load. Please try again.');});return()=>{active=false;};},[retry]);
  const filtered=useMemo(()=>filterStructures(catalog?.entries||[],query,kind),[catalog,query,kind]);
  const pages=Math.max(1,Math.ceil(filtered.length/CATALOG_PAGE_SIZE));
  const items=filtered.slice(page*CATALOG_PAGE_SIZE,(page+1)*CATALOG_PAGE_SIZE);
  async function choose(entry) {
    request.current?.abort();const controller=new AbortController();request.current=controller;setLoading(entry.id);setError('');
    try {const raw=await readCatalogStructure(entry,controller.signal);if(!controller.signal.aborted)onSelect(entry,raw);}
    catch(error){if(!controller.signal.aborted){setError('This built-in structure could not load. Please try again.');setLoading(null);}}
  }
  return <PlatformDialog title={t('Built-in structure library')} icon="Database" size="wide" className="catalog-dialog"
    description={t('Choose a structure to open it immediately. No upload required.')} onClose={close} actions={<>
    <div className="catalog-result-summary"><span role="status">{filtered.length.toLocaleString()} {t('structures found')}</span><small>PubChem · ChEMBL · RCSB PDB · <a href={`${import.meta.env.BASE_URL}structures/ATTRIBUTION.md`} target="_blank" rel="noreferrer">{t('Data sources & licenses')}</a></small></div>
    <nav aria-label={t('Catalog pages')}><IconButton name="ChevronLeft" label="Previous page" disabled={page===0||!!loading} onClick={()=>setPage(n=>n-1)}/><span>{page+1} / {pages}</span><IconButton name="ChevronRight" label="Next page" disabled={page+1>=pages||!!loading} onClick={()=>setPage(n=>n+1)}/></nav>
  </>}>
    <label className="catalog-search"><Icon name="Search" size={20}/><input data-dialog-focus aria-label={t('Search built-in structures')} placeholder={t('Search name, Chinese alias, formula, PDB / CID / ChEMBL ID')} value={query} onChange={event=>{setQuery(event.target.value);setPage(0);}}/>{query&&<IconButton name="X" label="Clear search" onClick={()=>{setQuery('');setPage(0);}}/>}</label>
    <div className="catalog-filters" role="group" aria-label={t('Structure type')}>{STRUCTURE_KINDS.filter(([key])=>!only||key===only).map(([key,label])=><button key={key} aria-pressed={kind===key} onClick={()=>{setKind(key);setPage(0);}}>{t(label)}<span>{catalog?(key==='all'?catalog.entries.length:catalog.counts[key]):'—'}</span></button>)}</div>
    <div className="catalog-results" aria-busy={!catalog||!!loading}>
      {error&&<p className="structure-error" role="alert">{t(error)} {!catalog&&<Button onClick={()=>setRetry(n=>n+1)}>{t('Retry')}</Button>}</p>}
      {!catalog&&!error?<p className="catalog-empty" role="status">{t('Loading structures…')}</p>:catalog&&!items.length?<div className="catalog-empty"><Icon name="Search" size={30}/><h3>{t('No matching structures')}</h3><p>{t('Try another name or identifier, or choose All structures.')}</p><Button onClick={()=>{setQuery('');setKind(only||'all');setPage(0);}}>{t('Reset search')}</Button></div>:<div className="catalog-grid">{items.map(entry=>{
        const zh=entry.aliases.find(alias=>/[\u3400-\u9fff]/.test(alias));
        return <article key={entry.id} className={`catalog-entry ${entry.kind}`}>
          <button className="catalog-select" disabled={!!loading} onClick={()=>choose(entry)} aria-label={`${t('Open structure')}: ${entry.name} · ${entry.sources[0].id}`}>
            <span className="catalog-symbol"><Icon name={entry.kind==='molecule'?'Atom':entry.kind==='protein'?'Dna2':'LayersIntersect'} size={25}/></span>
            <span className="catalog-entry-text"><strong title={entry.title||entry.name}>{language==='zh'&&zh?zh:entry.name}</strong><small title={entry.name}>{language==='zh'&&zh?entry.name:t(entry.category)}</small><span>{entry.formula||`${entry.atomCount.toLocaleString()} ${t('Atoms')}`}{entry.resolution?` · ${entry.resolution} Å`:''}<em>{t(entry.kind==='molecule'?'2D structure':'3D structure')}</em></span></span>
            <Icon name={loading===entry.id?'Hourglass':'ArrowUpRight'} size={18}/>
          </button>
          <div className="catalog-entry-source">{entry.sources.slice(0,2).map(source=><a key={source.id} href={source.url} target="_blank" rel="noreferrer" title={t('Open original source')}>{source.database} · {source.id}<Icon name="ExternalLink" size={11}/></a>)}</div>
        </article>;
      })}</div>}
    </div>
  </PlatformDialog>;
}
