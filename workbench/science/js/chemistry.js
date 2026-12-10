import Papa from 'papaparse';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_RECORDS = 1000;
export function readMoleculeFile(text, filename) {
  const ext = filename.split('.').pop().toLowerCase();
  if (ext === 'csv') {
    const parsed = Papa.parse(text, {header: true, skipEmptyLines: 'greedy', transformHeader: h => h.trim()});
    if (parsed.errors.length) throw new Error('CSV could not be read. Check the columns and quotation marks.');
    const fields = parsed.meta.fields || [];
    const column = fields.find(f => /^(smiles|canonical_smiles|isomeric_smiles)$/i.test(f));
    if (!column) throw new Error('CSV needs a column named smiles, canonical_smiles or isomeric_smiles.');
    const nameColumn = fields.find(f => /^(name|id|compound|compound_id)$/i.test(f));
    return limitRecords(parsed.data.map((r, i) => ({input: String(r[column] || ''), name: String(r[nameColumn] || `MOL-${i + 1}`)})));
  }
  if (ext === 'sdf' || ext === 'mol') {
    return limitRecords((ext === 'sdf' ? text.split(/^\$\$\$\$[ \t]*(?:\r?\n|$)/m) : [text]).filter(x => x.trim()).map((input, i) => ({input, name: input.split(/\r?\n/)[0].trim() || `MOL-${i + 1}`})));
  }
  if (!['smi', 'smiles', 'txt'].includes(ext)) throw new Error('Use a SMILES, SMI, MOL, SDF or CSV file.');
  return limitRecords(text.split(/\r?\n/).filter(l => l.trim() && !l.startsWith('#')).map((l, i) => {
    const [input, ...name] = l.trim().split(/\s+/); return {input, name: name.join(' ') || `MOL-${i + 1}`};
  }));
}
function limitRecords(records) {
  if (!records.length) throw new Error('The file contains no molecular records.');
  if (records.length > MAX_RECORDS) throw new Error('Use a file with at most 1,000 records.');
  return records;
}

export function analyzeMolecule(rdkit, raw) {
  const input = raw.includes('M  END') ? raw : raw.trim();
  if (!input.trim()) return {ok: false, error: 'Enter a SMILES string or upload a structure file.', checks: []};
  if (input.length > 150000) return {ok: false, error: 'This molecular record is too large for interactive inspection.', checks: []};
  let molecule;
  try { molecule = rdkit.get_mol(input); } catch { /* Report parser and sanitization separately below. */ }
  if (!molecule) {
    let parsed;
    try { parsed = rdkit.get_mol(input, JSON.stringify({sanitize: false, removeHs: false})); } catch { /* invalid syntax */ }
    const syntaxOk = !!parsed;
    parsed?.delete();
    return {ok: false, error: syntaxOk ? 'Chemical sanitization failed. Check atom valences and aromatic bonds.' : 'Structure could not be parsed. Check atom symbols, brackets and ring closures.', checks: [
      {label: 'SMILES / structure parsing', status: syntaxOk ? 'pass' : 'fail', detail: syntaxOk ? 'Passed' : 'Failed'},
      {label: 'Valence and aromaticity', status: syntaxOk ? 'fail' : 'pending', detail: syntaxOk ? 'Failed' : 'Not run'},
    ]};
  }
  try {
    const canonical = molecule.get_smiles();
    const descriptors = JSON.parse(molecule.get_descriptors());
    const json = JSON.parse(molecule.get_json());
    const has3d = json.molecules?.some(m => m.conformers?.some(c => c.dim === 3)) || molecule.has_coords() === 3;
    const originalMolblock = molecule.get_molblock();
    const count = molecule.get_num_atoms();
    if (count > 1500) return {ok: false, error: 'Use a small molecule with at most 1,500 atoms. Import proteins in the protein tab.', checks: []};
    const formula = formulaFromGraph(json);
    const unspecified = descriptors.NumUnspecifiedAtomStereoCenters || 0;
    const fragments = canonical.split('.').length;
    molecule.set_new_coords();
    const svg = molecule.get_svg_with_highlights(JSON.stringify({width: 800, height: 500, clearBackground: false, backgroundColour: [0.04, 0.09, 0.13, 0], bondLineWidth: 2, padding: 0.16, addStereoAnnotation: true, atomColourPalette: {0: [0.86,0.92,0.96], 1: [0.86,0.92,0.96], 6: [0.86,0.92,0.96], 7: [0.45,0.65,1], 8: [1,0.35,0.4], 9: [0.25,0.85,0.62], 16: [1,0.82,0.3], 17: [0.25,0.85,0.62], 35: [0.85,0.55,0.35]}}));
    return {ok: true, canonical, formula, descriptors, has3d, molblock: originalMolblock, svg, version: rdkit.version(), checks: [
      {label: 'SMILES / structure parsing', status: 'pass', detail: 'Passed'},
      {label: 'Valence and aromaticity', status: 'pass', detail: 'Passed'},
      {label: 'Atomic stereocenters', status: unspecified ? 'warning' : 'pass', detail: unspecified ? 'Unspecified stereocenters' : 'No unspecified stereocenters', count: unspecified || undefined},
      {label: 'Connected components', status: fragments > 1 ? 'warning' : 'pass', detail: fragments > 1 ? 'Multiple fragments; original structure retained' : 'Single component', count: fragments > 1 ? fragments : undefined},
    ]};
  } finally { molecule.delete(); }
}

// Count the original molecular graph, not InChI's neutralized formula layer.
function formulaFromGraph(json) {
  const symbols='* H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og'.split(' ');
  const counts=new Map();let charge=0;
  const add=(symbol,n=1)=>counts.set(symbol,(counts.get(symbol)||0)+n);
  for(const m of json.molecules)for(const atom of m.atoms){
    const a={...json.defaults.atom,...atom};
    const symbol=symbols[a.z];
    if(!symbol||a.z===0)return '—';
    add(a.isotope?`[${a.isotope}${symbol}]`:symbol);if(a.impHs)add('H',a.impHs);charge+=a.chg||0;
  }
  const carbon=[...counts.keys()].some(s=>s==='C'||/^\[\d+C\]$/.test(s));
  const element=s=>s.replace(/^\[\d+|\]$/g,'');
  const rank=s=>carbon?(element(s)==='C'?0:element(s)==='H'?1:2):2;
  const keys=[...counts.keys()].sort((a,b)=>rank(a)-rank(b)||element(a).localeCompare(element(b))||a.localeCompare(b));
  return keys.map(s=>s+(counts.get(s)>1?counts.get(s):'')).join('')+(charge?`${Math.abs(charge)>1?Math.abs(charge):''}${charge>0?'+':'−'}`:'');
}
