import React from 'react';
import {useApp,Icon,Badge,Button} from './App';
import {useLocale} from './i18n';

const agentPages={
 'agent-builder':{icon:'Robot',title:'Agent Builder',description:'Configure research agents from models, tools and instructions.'},
 'agent-workflow':{icon:'Sitemap',title:'Agent Workflow',description:'Chain agents and tools into multi-step research workflows.'}
};
export function AgentPage({page}){
 const {t}=useLocale(),{navigate}=useApp();const entry=agentPages[page];
 return <div className="agent-page"><section className="agent-placeholder" aria-labelledby="agent-title">
   <div className="agent-placeholder-top"><span className="agent-icon"><Icon name={entry.icon} size={24}/></span><Badge>{t('Planned')}</Badge></div>
   <h1 id="agent-title">{t(entry.title)}</h1><p>{t(entry.description)}</p>
   <p className="muted">{t('This page is a placeholder. No agents are configured or executed yet.')}</p>
   <Button icon="Cube" onClick={()=>navigate('models')}>{t('Browse models')}</Button>
 </section></div>;
}
