import {models,apps} from './catalog.js';import {themeToggle,icon} from './shell.js';
const theme=document.getElementById('theme');theme.innerHTML=icon('sun');themeToggle(theme);
document.getElementById('review-count').textContent=models.filter(x=>x.available).length;
document.getElementById('app-count').textContent=apps.filter(x=>x.available).length;
