/* Keep the shared HU LAB shell. Shared navigation presentation is used on all workspace pages. */
import {sidebar, footer, icon} from '../platform/shell.js';
const side = document.getElementById('sidebar');
side.innerHTML = sidebar('assistant') + footer('assistant');
document.getElementById('breadcrumb').innerHTML = `${icon('sidebar')}<span>My</span><span class="crumb-divider">/</span><strong>Agent Builder</strong>`;
document.getElementById('theme').innerHTML = icon('sun');
document.getElementById('agent-page-mark').innerHTML = icon('agent');
document.getElementById('agent-welcome-mark').innerHTML = icon('agent');
await import('./page.js');
