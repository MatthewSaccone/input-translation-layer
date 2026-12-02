import {createReviewClient} from '../local-review/client.js';
export const paths={home:'M3 10l9-7 9 7v10H3zM9 20v-7h6v7',models:'m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3zM4 7.5l8 4.5 8-4.5M12 12v9',apps:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',workflows:'M10 3h4v4h-4zM3 17h5v4H3zM16 17h5v4h-5zM12 7v5M5.5 17v-5h13v5',agent:'M4 4h16v12H9l-5 4zM8 9h8m-8 3h5',experiments:'M9 3h6M10 3v7l-6 9q0 2 2 2h12q2 0 2-2l-6-9V3M8 16h8',library:'M4 6c0-4 16-4 16 0v12c0 4-16 4-16 0zM4 6c0 4 16 4 16 0M4 12c0 4 16 4 16 0',settings:'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',help:'M12 2a10 10 0 1 0 0 20 10 10 0 1 0 0-20M9 8a3 3 0 1 1 4 3c-1 1-1 2-1 3m0 3h.01',server:'M3 4h18v6H3zM3 14h18v6H3zM7 7h.01M7 17h.01m4-10h6m-6 10h6',search:'M10 3a7 7 0 1 0 0 14 7 7 0 1 0 0-14m5 12 6 6',sun:'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',sidebar:'M3 4h18v16H3zM9 4v16'};
export function icon(name){return `<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]||paths.models}"/></svg>`;}
const nav=[['Explore',[['models','Models','models'],['apps','Applications','apps'],['workflows','Workflows','workflows']]],['My',[['my-models','My models','models'],['my-apps','My applications','apps'],['my-workflows','My workflows','workflows'],['assistant','Agent Builder','agent']]],['Project',[['experiment-results','Experiments','experiments'],['library','Compound library','library']]]];
const utilityNav=[['algorithm-registry','Algorithm registry','server'],['activity','Activity history','experiments'],['demo-workflows','Workflow demonstrations','workflows'],['review','Mock review jobs','experiments'],['standalone-runs','Standalone runs','experiments'],['local-resources','Local resources','library']];
export const routeHref=id=>id==='assistant'?'/assistant.html':id==='review'?'/review.html':`/workspace.html#${id}`;
function link(id,label,glyph,active){return `<a class="nav${id===active?' active':''}" href="${routeHref(id)}"${id===active?' aria-current="page"':''}>${icon(glyph)}<span>${label}</span></a>`;}
export function sidebar(active){
 const toolsOpen=utilityNav.some(([id])=>id===active);
 return `<a class="shell-brand" href="/" aria-label="HU LAB homepage">HU <span>LAB</span></a><nav class="platform-nav" aria-label="Workspace sections">${nav.map(([label,items])=>`<div class="sidebar-title">${label}</div>${items.map(([id,text,glyph])=>link(id,text,glyph,active)).join('')}`).join('')}<details class="platform-extra-nav"${toolsOpen?' open':''}><summary>More tools</summary><div class="platform-extra-links">${utilityNav.map(([id,text,glyph])=>link(id,text,glyph,active)).join('')}</div></details></nav>`;
}
export function workspaceSection(active){return active==='assistant'||active.startsWith('my-')?'My':active==='settings'||active==='help'?'Workspace':active==='algorithm-registry'||['library','standalone-runs','experiment-results','activity','local-resources','demo-workflows','review'].includes(active)?'Project':'Explore';}
export function footer(active){return `<div class="platform-bottom"><div class="sidebar-footer">${icon('server')}<div>Compute environment<small id="runtime-label">Local workspace · review only</small></div></div>${link('settings','Settings','settings',active)}${link('help','Help & support','help',active)}</div>`;}
export function themeToggle(button){button.addEventListener('click',()=>{const next=document.documentElement.dataset.theme==='light'?'dark':'light';document.documentElement.dataset.theme=next;document.documentElement.style.colorScheme=next;try{localStorage.setItem('local-review-theme',next);}catch{}});}
export async function updateStatus(el){try{const h=await createReviewClient().health();if(h.status!=='ok'||h.execution_ready!==false)throw Error('Unexpected response');el.textContent='Local runtime · Review mode';el.dataset.state='connected';}catch{el.textContent='Local runtime · Disconnected';el.dataset.state='offline';}}
export function enhanceExisting(active){
 const side=document.querySelector('.shell-sidebar');
 const keep=active==='assistant'?[...side.querySelectorAll('#new-chat,#chat-history,.sidebar-heading,#jobs')]:[];
 side.innerHTML=sidebar(active);
 if(keep.length){const d=document.createElement('div');d.className='agent-side-actions';d.append(...keep);side.append(d);}
 side.insertAdjacentHTML('beforeend',footer(active));
 const crumb=document.querySelector('.breadcrumb');
 if(crumb){const strong=crumb.querySelector('strong');crumb.innerHTML=`${icon('sidebar')}<span>${workspaceSection(active)}</span><span class="crumb-divider">/</span>`;if(strong)crumb.append(strong);}
}
