// Pure RDKit helpers for the batch chemistry tools. Every function takes an
// initialised RDKit module so the same code runs in the browser and in tests.
import Papa from 'papaparse';
import {readMoleculeFile, MAX_RECORDS} from './chemistry.js';

export const DRAW_OPTIONS = {width: 260, height: 180, clearBackground: false, bondLineWidth: 1.6, padding: 0.12,
  atomColourPalette: {0: [0.86,0.92,0.96], 1: [0.86,0.92,0.96], 6: [0.86,0.92,0.96], 7: [0.45,0.65,1], 8: [1,0.35,0.4], 9: [0.25,0.85,0.62], 16: [1,0.82,0.3], 17: [0.25,0.85,0.62], 35: [0.85,0.55,0.35]}};

// Text box input: one record per line, "SMILES optional name".
export function parseMoleculeList(text) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  if (lines.length > MAX_RECORDS) throw new Error('Use at most 1,000 molecules at a time.');
  return lines.map((line, i) => {const [input, ...name] = line.split(/\s+/); return {input, name: name.join(' ') || `MOL-${i + 1}`};});
}
export function parseMoleculeFile(text, filename) {
  return readMoleculeFile(text, filename);
}

function withMol(rdkit, input, fn) {
  let mol = null;
  try { mol = rdkit.get_mol(input.includes('M  END') ? input : input.trim()); } catch { mol = null; }
  if (!mol || !mol.is_valid()) { mol?.delete(); return null; }
  try { return fn(mol); } finally { mol.delete(); }
}
export function depict(rdkit, input, highlight) {
  return withMol(rdkit, input, mol => highlight ? mol.get_svg_with_highlights(JSON.stringify({...DRAW_OPTIONS, ...highlight})) : mol.get_svg_with_highlights(JSON.stringify(DRAW_OPTIONS)));
}

export function computeProperties(rdkit, records) {
  return records.map(record => withMol(rdkit, record.input, mol => {
    const d = JSON.parse(mol.get_descriptors());
    const values = {mw: d.amw, logp: d.CrippenClogP, tpsa: d.tpsa, hbd: d.lipinskiHBD, hba: d.lipinskiHBA, rotb: d.NumRotatableBonds, rings: d.NumRings, heavy: d.NumHeavyAtoms, fsp3: d.FractionCSP3};
    const violations = [values.mw > 500, values.logp > 5, values.hbd > 5, values.hba > 10].filter(Boolean).length;
    return {...record, ok: true, smiles: mol.get_smiles(), values, violations};
  }) || {...record, ok: false, error: 'Structure could not be parsed.'});
}

export function convertStructure(rdkit, input) {
  const result = withMol(rdkit, input, mol => {
    const inchi = mol.get_inchi();
    const kekule = mol.copy(); kekule.convert_to_kekule_form();
    try {
      return {ok: true, outputs: [
        ['Canonical SMILES', mol.get_smiles()],
        ['Kekulé SMILES', kekule.get_smiles(JSON.stringify({kekuleSmiles: true}))],
        ['CXSMILES', mol.get_cxsmiles()],
        ['InChI', inchi],
        ['InChIKey', inchi ? rdkit.get_inchikey_for_inchi(inchi) : ''],
        ['Molfile V2000', mol.get_molblock()],
        ['Molfile V3000', mol.get_v3Kmolblock()],
      ], version: rdkit.version()};
    } finally { kekule.delete(); }
  });
  return result || {ok: false, error: 'Structure could not be parsed. Check atom symbols, brackets and ring closures.'};
}

export function substructureSearch(rdkit, query, records) {
  let qmol = null;
  try { qmol = rdkit.get_qmol(query.trim()); } catch { qmol = null; }
  if (!query.trim() || !qmol || !qmol.is_valid()) { qmol?.delete(); return {ok: false, error: 'The query could not be read as SMARTS or SMILES.'}; }
  try {
    const rows = records.map(record => withMol(rdkit, record.input, mol => {
      const matches = JSON.parse(mol.get_substruct_matches(qmol) || '[]');
      const list = Array.isArray(matches) ? matches : [matches];
      const hits = list.filter(m => m && m.atoms && m.atoms.length);
      return {...record, ok: true, count: hits.length, atoms: [...new Set(hits.flatMap(m => m.atoms))], bonds: [...new Set(hits.flatMap(m => m.bonds))]};
    }) || {...record, ok: false, count: 0, error: 'Structure could not be parsed.'});
    return {ok: true, rows, matched: rows.filter(r => r.count > 0).length};
  } finally { qmol.delete(); }
}

function largestFragment(rdkit, mol) {
  const frags = mol.get_frags();
  let best = null, bestAtoms = -1;
  try {
    for (let i = 0; i < frags.molList.size(); i++) {
      const frag = frags.molList.next();
      const atoms = frag.get_num_atoms();
      if (atoms > bestAtoms) { best?.delete(); best = frag; bestAtoms = atoms; } else frag.delete();
    }
  } finally { frags.molList.delete?.(); }
  try { return best.get_smiles(); } finally { best.delete(); }
}
export function deduplicate(rdkit, records, {stripSalts = false, ignoreStereo = false} = {}) {
  const groups = new Map(), invalid = [];
  records.forEach((record, index) => {
    const key = withMol(rdkit, record.input, mol => {
      let smiles = stripSalts ? largestFragment(rdkit, mol) : mol.get_smiles();
      if (ignoreStereo) smiles = withMol(rdkit, smiles, m => m.get_smiles(JSON.stringify({doIsomericSmiles: false})));
      return smiles;
    });
    if (!key) { invalid.push({...record, index}); return; }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({...record, index});
  });
  const list = [...groups.entries()].map(([key, members]) => ({key, members}));
  return {unique: list, duplicates: list.filter(g => g.members.length > 1), invalid, total: records.length};
}

export function toCSV(rows) {
  return Papa.unparse(rows);
}
