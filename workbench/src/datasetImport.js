// Reading an uploaded file into a dataset: detect what kind of file it is,
// show what the columns mean, let the person correct that, then check the rows.
//
// Phase 1 of docs/agent-run-flow-and-model-manifest.md's sibling design
// "药物专家使用流程与 Agent 设计": an upload produces a dataset object, not a
// one-off text box. Everything here is pure so it can be tested without a
// browser; storage lives in datasetStore.js.
//
// Molecular file formats are parsed by the science module (parseMoleculeFile);
// this file only handles columns, naming and row-level checks.
import Papa from 'papaparse';
import {parseMoleculeFile} from '../science/js/toolChemistry.js';

export const MAX_DATASET_BYTES = 10 * 1024 * 1024;
export const MAX_DATASET_ROWS = 5000;

// Dataset kinds, in the order the import dialog offers them.
export const DATASET_KINDS = {
  molecules: {id: 'molecules', label: ['分子列表', 'Molecule list'], icon: 'Atom', ext: ['smi', 'smiles', 'txt', 'sdf', 'mol']},
  measurements: {id: 'measurements', label: ['实验数据', 'Experimental data'], icon: 'ChartBar', ext: ['tsv']},
  structure: {id: 'structure', label: ['靶点结构', 'Target structure'], icon: 'Cube', ext: ['pdb', 'cif', 'mmcif', 'ent']},
  results: {id: 'results', label: ['模型输出', 'Model output'], icon: 'Sparkles', ext: ['json']},
};
export const kindLabel = (kind, zh) => DATASET_KINDS[kind]?.label[zh ? 0 : 1] || kind;

export const fileExtension = filename => String(filename || '').split('.').pop().toLowerCase();

// A CSV can be either a molecule list or a table of measurements; which one it
// is depends on the columns, so it is decided after parsing (inspectFile).
export function detectKind(filename) {
  const ext = fileExtension(filename);
  if (ext === 'csv') return 'table';
  for (const kind of Object.values(DATASET_KINDS)) if (kind.ext.includes(ext)) return kind.id;
  return '';
}

// Header names that usually carry the structure, the record's name, or a
// measured value. Only used to pre-fill the mapping step, which the person edits.
const STRUCTURE_HEADERS = /^(smiles|canonical_smiles|isomeric_smiles|structure|mol|molblock|inchi)$/i;
const NAME_HEADERS = /^(name|id|compound|compound_id|molecule|title|label)$/i;
const looksNumeric = value => value !== '' && value !== null && value !== undefined && Number.isFinite(Number(value));

export function guessMapping(fields, rows) {
  const structure = fields.find(f => STRUCTURE_HEADERS.test(f)) || '';
  const name = fields.find(f => f !== structure && NAME_HEADERS.test(f)) || '';
  const sample = rows.slice(0, 20);
  const values = fields.filter(f => f !== structure && f !== name
    && sample.length > 0 && sample.filter(r => looksNumeric(r[f])).length >= Math.ceil(sample.length * 0.6));
  return {structure, name, values};
}

export function parseTable(text, maxRows = MAX_DATASET_ROWS) {
  const parsed = Papa.parse(text, {header: true, skipEmptyLines: 'greedy', transformHeader: h => h.trim()});
  // A one-column file has no delimiter to find; that is fine, the header check below decides.
  const fields = (parsed.meta.fields || []).filter(Boolean);
  if (!fields.length) throw new Error('The first row needs column names. Check the separators and quotation marks.');
  const rows = parsed.data.map(row => Object.fromEntries(fields.map(f => [f, row[f] === undefined || row[f] === null ? '' : String(row[f]).trim()])));
  if (!rows.length) throw new Error('The file has column names but no rows.');
  if (rows.length > maxRows) throw new Error(`Use a file with at most ${maxRows} rows.`);
  return {fields, rows};
}

/**
 * Step 2 of the upload flow: what the file looks like and what each column
 * probably means. Returns the kind, the rows as plain objects, and a mapping
 * the person can correct before the dataset is built.
 */
export function inspectFile(text, filename, bytes = text.length) {
  if (bytes > MAX_DATASET_BYTES) throw new Error('Use a file smaller than 10 MB. Larger files belong in the HU LAB desktop app.');
  const kind = detectKind(filename);
  if (!kind) throw new Error('Use a SMILES, SMI, SDF, MOL, CSV, TSV, PDB or mmCIF file.');
  if (kind === 'structure') {
    const lines = text.split(/\r?\n/);
    return {kind, fields: [], rows: [], mapping: {structure: '', name: '', values: []}, text,
      preview: lines.slice(0, 12).join('\n'), lineCount: lines.length};
  }
  if (kind === 'results') {
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { throw new Error('This model-output file is not valid JSON.'); }
    return {kind, fields: [], rows: [], mapping: {structure: '', name: '', values: []}, text, result: parsed};
  }
  if (kind === 'table' || kind === 'measurements') {
    const {fields, rows} = parseTable(text);
    const mapping = guessMapping(fields, rows);
    // A table with a structure column and no measured columns is a molecule list.
    return {kind: mapping.structure && !mapping.values.length ? 'molecules' : 'measurements', fields, rows, mapping, text};
  }
  const records = parseMoleculeFile(text, filename);
  const rows = records.map(r => ({structure: r.input, name: r.name}));
  return {kind: 'molecules', fields: ['structure', 'name'], rows,
    mapping: {structure: 'structure', name: 'name', values: []}, text};
}

/**
 * Step 3: row-level checks. Structural only — it says whether a row has the
 * cells the mapping promises, never whether a structure is chemically sound.
 * RDKit validation stays in the validation application and in the agent.
 */
export function checkRows(rows, mapping) {
  const missing = [], duplicates = new Map(), nonNumeric = {};
  const seen = new Map();
  rows.forEach((row, index) => {
    if (mapping.structure && !String(row[mapping.structure] || '').trim()) missing.push(index);
    const name = mapping.name ? String(row[mapping.name] || '').trim() : '';
    if (name) {
      if (seen.has(name)) duplicates.set(name, [...(duplicates.get(name) || [seen.get(name)]), index]);
      else seen.set(name, index);
    }
    for (const column of mapping.values || []) {
      const cell = row[column];
      if (String(cell ?? '').trim() === '' || looksNumeric(cell)) continue;
      (nonNumeric[column] ||= []).push(index);
    }
  });
  return {
    total: rows.length,
    usable: rows.length - missing.length,
    missing,
    duplicateNames: [...duplicates.entries()].map(([name, indexes]) => ({name, indexes})),
    nonNumeric,
    ok: !missing.length && !Object.keys(nonNumeric).length,
  };
}

export const defaultDatasetName = filename => String(filename || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Dataset';

/** A molecule dataset back as the "structure name" lines the batch tools take. */
export function rowsToList(rows, mapping = {}) {
  const structure = mapping.structure || 'structure', name = mapping.name || 'name';
  return rows.map((row, i) => {
    const value = String(row[structure] ?? '').trim();
    if (!value) return '';
    const label = String(row[name] ?? '').trim().replace(/\s+/g, '-') || `MOL-${i + 1}`;
    return `${value.includes('M  END') ? value.split('\n').join(' ') : value} ${label}`;
  }).filter(Boolean).join('\n');
}

/** Files the chat turns into a dataset instead of plain text: they have rows. */
export const DATASET_FILE_EXTENSIONS = ['csv', 'tsv', 'smi', 'smiles', 'sdf', 'mol', 'pdb', 'cif', 'mmcif', 'ent'];
export const isDatasetFile = filename => DATASET_FILE_EXTENSIONS.includes(fileExtension(filename));
