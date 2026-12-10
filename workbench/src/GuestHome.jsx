import React from 'react';
import {useLocale,LanguageSwitcher} from './i18n';
import {ThemeSwitcher} from './theme';
import {RepositoryControl,useRepositoryAuth} from './Repository';
import './guest-home.css';

export function GuestHome(){
 const {language}=useLocale(),zh=language==='zh';const {status,setOpen,setStatus,refresh}=useRepositoryAuth();
 return <div className="guest-home"><header className="guest-header"><b>HU <span>LAB</span></b><div><ThemeSwitcher/><LanguageSwitcher/><RepositoryControl/></div></header>
 <main><section className="guest-hero"><div><span className="guest-kicker">HU LAB · {zh?'分子研究平台':'MOLECULAR RESEARCH PLATFORM'}</span><h1>{zh?'从研究问题，走向分子发现。':'From research questions to molecular discovery.'}</h1><p>{zh?'在一个工作空间中探索研究工具、管理模型与数据，并在自己的电脑上运行可用的模型。':'Explore research tools, manage models and datasets, and run available models on your own computer.'}</p>{status==='unavailable'?<><p role="alert" className="guest-alert">{zh?'暂时连不上登录服务，请稍后重试。':'The sign-in service cannot be reached right now.'}</p><button type="button" className="guest-action" onClick={()=>{setStatus('loading');refresh();}}>{zh?'重试':'Try again'}</button></>:<button type="button" className="guest-action" disabled={status==='loading'} onClick={()=>setOpen(true)}>{status==='loading'?(zh?'正在检查登录状态…':'Checking session…'):(zh?'登录并进入平台':'Sign in to enter')} <span aria-hidden="true">↗</span></button>}</div><div className="guest-visual" aria-hidden="true"><div className="guest-orbit orbit-a"/><div className="guest-orbit orbit-b"/><div className="guest-core"/><i/><i/><i/><i/></div></section>
 <section className="guest-features"><article><span>01</span><h2>{zh?'探索与管理':'Explore and organize'}</h2><p>{zh?'登录后查看平台内的研究资源和数据。':'Access the platform’s research resources after signing in.'}</p></article><article><span>02</span><h2>{zh?'本地优先':'Local first'}</h2><p>{zh?'在自己的设备上处理研究输入并保存结果。':'Work with research inputs and save results on your own device.'}</p></article><article><span>03</span><h2>{zh?'适合研究工作流':'Built for research workflows'}</h2><p>{zh?'通过桌面客户端或命令行连接你的工作流程。':'Connect your workflow through the desktop client or command line.'}</p></article></section></main>
 <footer>HU LAB <span>{zh?'研究平台 · 测试环境':'Research platform · Test environment'}</span></footer></div>;
}
