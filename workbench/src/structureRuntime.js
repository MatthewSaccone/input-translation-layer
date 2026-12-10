import rdkitScript from '@rdkit/rdkit?url';
import rdkitWasm from '@rdkit/rdkit/RDKit_minimal.wasm?url';
import viewerScript from '3dmol/build/3Dmol-min.js?url';
const pending = new Map();
function loadScript(src) {
  if (!pending.has(src)) pending.set(src, new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src; script.async = true;
    script.onload = resolve;
    script.onerror = () => {script.remove(); pending.delete(src); reject(new Error('Structure tools could not load. Please try again.'));};
    document.head.appendChild(script);
  }));
  return pending.get(src);
}
let rdkitPromise;
export function loadRDKit() {
  if (!rdkitPromise) rdkitPromise = loadScript(rdkitScript).then(() => window.initRDKitModule({locateFile: () => rdkitWasm})).catch(e => {rdkitPromise = undefined; throw e;});
  return rdkitPromise;
}
export async function load3DMol() { await loadScript(viewerScript); return window.$3Dmol; }
