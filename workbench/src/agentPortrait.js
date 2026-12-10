import portrait1 from './assets/agent-avatars/agent-01-tidal-scholar-256.webp';
import portrait2 from './assets/agent-avatars/agent-02-coral-observer-256.webp';
import portrait3 from './assets/agent-avatars/agent-03-violet-navigator-256.webp';
import portrait4 from './assets/agent-avatars/agent-04-amber-pilot-256.webp';
import portrait5 from './assets/agent-avatars/agent-05-moss-listener-256.webp';
import portrait6 from './assets/agent-avatars/agent-06-cobalt-inspector-256.webp';

const PORTRAITS=[portrait1,portrait2,portrait3,portrait4,portrait5,portrait6];
export function agentPortrait(id) {
 let hash=0;
 for (const c of id) hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
 return PORTRAITS[hash%PORTRAITS.length];
}
