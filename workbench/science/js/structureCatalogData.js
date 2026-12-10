export const CATALOG_PAGE_SIZE = 12;
export const STRUCTURE_KINDS = [['all','All structures'],['molecule','Small molecule'],['protein','Protein'],['complex','Complex']];
const base = `${import.meta.env?.BASE_URL || '/'}structures/`;
let catalogPromise;
export function loadStructureCatalog() {
  if (!catalogPromise) catalogPromise = fetch(`${base}catalog.json`).then(async response => {
    if (!response.ok) throw new Error('The built-in library could not load. Please try again.');
    const catalog = await response.json();
    if (catalog.version !== 1 || !Array.isArray(catalog.entries)) throw new Error('The built-in library could not load. Please try again.');
    return catalog;
  }).catch(error => {catalogPromise = null; throw error;});
  return catalogPromise;
}
export function filterStructures(entries, query='', kind='all') {
  const words=query.normalize('NFKC').trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter(entry => {
    if (kind!=='all' && entry.kind!==kind) return false;
    const search=[entry.id,entry.name,entry.title,entry.formula,...entry.aliases,...entry.ligands||[],...entry.sources.map(s=>`${s.database} ${s.id}`)].join(' ').normalize('NFKC').toLocaleLowerCase();
    return words.every(word=>search.includes(word));
  });
}
export async function readCatalogStructure(entry, signal) {
  if (entry.kind==='molecule') return entry.smiles;
  if (!/^pdb\/[a-z0-9]{4}\.pdb$/i.test(entry.asset)) throw new Error('This built-in structure could not load. Please try again.');
  const response=await fetch(`${base}${entry.asset}`,{signal});
  if (!response.ok) throw new Error('This built-in structure could not load. Please try again.');
  const raw=await response.text();
  if (!/^ATOM  /m.test(raw)) throw new Error('This built-in structure could not load. Please try again.');
  return raw;
}
