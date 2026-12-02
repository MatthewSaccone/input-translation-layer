import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {sidebar,footer,routeHref,workspaceSection} from '../platform/shell.js';
const main=['models','apps','workflows','my-models','my-apps','my-workflows','assistant','experiment-results','library'];
const tools=['algorithm-registry','activity','demo-workflows','review','standalone-runs','local-resources'];
const read=file=>fs.readFileSync(new URL(`../${file}`,import.meta.url),'utf8');
test('all primary and utility pages share the same ordered navigation and exactly one active link',()=>{
 for(const active of [...main,...tools,'settings','help']){
  const html=sidebar(active)+footer(active);
  const normal=html.split('<details class="platform-extra-nav"')[0];
  let previous=-1;
  for(const id of main){const at=normal.indexOf(`href="${routeHref(id)}"`);assert.ok(at>previous,id);previous=at;}
  for(const id of tools){assert.ok(!normal.includes(`href="${routeHref(id)}"`),id);assert.equal(html.split(`href="${routeHref(id)}"`).length,2,id);}
  assert.equal((html.match(/aria-current="page"/g)||[]).length,1,active);
  assert.ok(html.includes(`href="${routeHref(active)}" aria-current="page"`));
  assert.equal(html.includes('<details class="platform-extra-nav" open>'),tools.includes(active));
 }
});
test('workspace breadcrumbs reflect the actual shared navigation groups',()=>{
 for(const active of ['models','apps','workflows'])assert.equal(workspaceSection(active),'Explore');
 for(const active of ['assistant','my-models','my-apps','my-workflows'])assert.equal(workspaceSection(active),'My');
 for(const active of [...tools,'library','experiment-results'])assert.equal(workspaceSection(active),'Project');
 for(const active of ['settings','help'])assert.equal(workspaceSection(active),'Workspace');
});
test('all workspace entry pages use the shared frame and theme, with a single connection indicator',()=>{
 for(const file of ['assistant.html','workspace.html','review.html']){
  const html=read(file);assert.match(html,/class="app-shell platform-shell/);assert.match(html,/id="sidebar"/);assert.match(html,/id="breadcrumb"/);assert.match(html,/class="top-actions"/);assert.match(html,/id="theme" class="icon-button"/);assert.match(html,/\/platform\/platform.css/);assert.equal((html.match(/id="connection"/g)||[]).length,1);
 }
 assert.match(read('platform/workspace.js'),/sidebar\(active\)\+footer\(active\)/);
 assert.match(read('platform/review-entry.js'),/enhanceExisting\('review'\)/);
 assert.match(read('chat/reference-entry.js'),/sidebar\('assistant'\) \+ footer\('assistant'\)/);
 assert.match(read('index.html'),/class="landing-header"/);
});
