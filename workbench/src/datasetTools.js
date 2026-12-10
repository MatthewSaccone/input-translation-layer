// The agent's data tools. Before these, every molecule had to be written into a
// tool call by the model itself, so a few hundred rows were out of reach. Now
// the rows stay in the browser and the model works with ids, filters and counts.
//
// Pure where it can be: queryRows and friends are tested without a browser; only
// the four run* entry points touch the dataset store.
import {chatDatasetStore} from './chatDatasets.js';
import {makeDataset} from './datasetStore.js';
import {rowsToList} from './datasetImport.js';

export const MAX_QUERY_ROWS = 200;
const DEFAULT_QUERY_ROWS = 50;
export const MAX_WRITE_ROWS = 2000;

const compare = (a, b, test) => {
  const x = Number(a), y = Number(b);
  return String(a ?? '').trim() !== '' && Number.isFinite(x) && Number.isFinite(y) && test(x, y);
};
const OPS = {
  '=': (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase(),
  '!=': (a, b) => String(a).trim().toLowerCase() !== String(b).trim().toLowerCase(),
  // An empty or non-numeric cell is missing data, not zero, so it matches no
  // comparison. Otherwise "below 20" would quietly sweep in every blank row.
  '>': (a, b) => compare(a, b, (x, y) => x > y),
  '<': (a, b) => compare(a, b, (x, y) => x < y),
  '>=': (a, b) => compare(a, b, (x, y) => x >= y),
  '<=': (a, b) => compare(a, b, (x, y) => x <= y),
  contains: (a, b) => String(a).toLowerCase().includes(String(b).toLowerCase()),
  empty: a => String(a ?? '').trim() === '',
  'not empty': a => String(a ?? '').trim() !== '',
};
export const QUERY_OPS = Object.keys(OPS);

const numeric = list => list.map(Number).filter(Number.isFinite);
/** min, max, mean and the count of cells that are numbers, for one column. */
export function columnStats(rows, column) {
  const values = numeric(rows.map(row => row[column]).filter(v => String(v ?? '').trim() !== ''));
  if (!values.length) return null;
  const sum = values.reduce((a, b) => a + b, 0);
  const round = n => Math.round(n * 1000) / 1000;
  return {count: values.length, min: round(Math.min(...values)), max: round(Math.max(...values)), mean: round(sum / values.length)};
}

/**
 * Filter, sort and cut a dataset's rows. Every returned row keeps its original
 * index, so a later write_dataset can name the rows it wants without copying them.
 */
export function queryRows(rows, {where = [], sort, limit = DEFAULT_QUERY_ROWS, columns} = {}) {
  const indexed = rows.map((row, index) => ({index, row}));
  const bad = where.find(rule => !OPS[rule?.op]);
  if (bad) throw new Error(`INVALID_INPUT|Unknown filter "${bad.op}". Use one of: ${QUERY_OPS.join(', ')}.`);
  let kept = indexed;
  for (const rule of where) kept = kept.filter(({row}) => OPS[rule.op](row[rule.column], rule.value));
  if (sort?.column) {
    const down = String(sort.direction || 'asc').toLowerCase() === 'desc';
    kept = [...kept].sort((a, b) => {
      const x = a.row[sort.column], y = b.row[sort.column];
      const nx = Number(x), ny = Number(y);
      const cmp = Number.isFinite(nx) && Number.isFinite(ny) ? nx - ny : String(x ?? '').localeCompare(String(y ?? ''));
      return down ? -cmp : cmp;
    });
  }
  const size = Math.min(Math.max(1, Number(limit) || DEFAULT_QUERY_ROWS), MAX_QUERY_ROWS);
  const page = kept.slice(0, size).map(({index, row}) => ({
    row: index + 1,
    ...(columns?.length ? Object.fromEntries(columns.filter(c => c in row).map(c => [c, row[c]])) : row),
  }));
  return {matched: kept.length, returned: page.length, rows: page};
}

/** Rows of a molecule dataset as the `molecules` a calculation tool takes. */
export function datasetMolecules(rows, mapping = {}, limit = 500) {
  const structure = mapping.structure || 'structure', name = mapping.name || 'name';
  return rows.slice(0, limit).map((row, i) => ({smiles: String(row[structure] ?? '').trim(), name: String(row[name] ?? '').trim() || `MOL-${i + 1}`}))
    .filter(m => m.smiles);
}

export const DATASET_TOOL_DEFS = [
  {
    name: 'list_datasets',
    description: 'List the available imported files and downloaded built-in datasets with their actual records. Call it first whenever they mention their data, a file, a list or "my compounds", instead of asking them to paste anything.',
    input_schema: {type: 'object', properties: {}},
  },
  {
    name: 'describe_dataset',
    description: 'What one dataset holds: its columns, which column is the structure, which are measured values, the import checks and the first few rows. Call it before querying, so you use the real column names.',
    input_schema: {type: 'object', properties: {dataset_id: {type: 'string'}}, required: ['dataset_id']},
  },
  {
    name: 'query_dataset',
    description: 'Filter, sort and read rows of a dataset without pulling all of it into the conversation. Returns how many rows matched, a page of them (at most 200) with their row numbers, and min/max/mean for the measured columns. Use it for "how many", "which ones" and "the top N" questions.',
    input_schema: {type: 'object', properties: {
      dataset_id: {type: 'string'},
      where: {type: 'array', maxItems: 6, description: 'Filters, all of which must hold.', items: {type: 'object', properties: {
        column: {type: 'string'}, op: {type: 'string', enum: QUERY_OPS}, value: {type: 'string'},
      }, required: ['column', 'op']}},
      sort: {type: 'object', properties: {column: {type: 'string'}, direction: {type: 'string', enum: ['asc', 'desc']}}, required: ['column']},
      limit: {type: 'integer', minimum: 1, maximum: MAX_QUERY_ROWS, description: 'Rows to return, default 50.'},
      columns: {type: 'array', items: {type: 'string'}, description: 'Only these columns, to keep the answer small.'},
    }, required: ['dataset_id']},
  },
  {
    name: 'write_dataset',
    description: 'Save a result as a new dataset the person keeps, so the next step can use it. Either take rows out of an existing dataset by their row numbers (cheap, keeps every column), or give the rows yourself. Say in your reply that you saved it and what it is called.',
    input_schema: {type: 'object', properties: {
      name: {type: 'string', description: 'A short name in the person\'s language.'},
      from_dataset_id: {type: 'string', description: 'Copy rows out of this dataset.'},
      keep_rows: {type: 'array', items: {type: 'integer', minimum: 1}, maxItems: MAX_WRITE_ROWS, description: 'Row numbers to keep, as query_dataset returned them.'},
      rows: {type: 'array', maxItems: 500, description: 'Rows to write when they do not come from an existing dataset.',
        items: {type: 'object', properties: {structure: {type: 'string'}, name: {type: 'string'}}, required: ['structure']}},
      note: {type: 'string', description: 'One line on how these rows were chosen, kept with the dataset.'},
    }, required: ['name']},
  },
];

const short = meta => meta.kind === 'catalog'
  ? {id: meta.id, name: meta.name, kind: meta.kind, rows_available: false}
  : ({id: meta.id, name: meta.name, kind: meta.kind, rows: meta.rowCount,
  columns: meta.fields, structure_column: meta.mapping?.structure || null, value_columns: meta.mapping?.values || [],
  imported_from: meta.source?.filename || '', problems: meta.check && !meta.check.ok
    ? {missing_structure: meta.check.missing, repeated_names: meta.check.duplicateNames, non_numeric_columns: meta.check.nonNumeric} : null});

async function need(id, store, allowCatalog = false) {
  const found = await store.load(String(id || ''));
  if (!found) throw new Error('INVALID_INPUT|No dataset with that id. Call list_datasets to see what the person has.');
  if (found.meta.kind === 'catalog' && !allowCatalog) {
    throw new Error('INVALID_INPUT|This is a saved catalog source. Import a data file under "My data" and select that dataset for row analysis.');
  }
  return found;
}

/** Runs one data tool. Returns what goes back to the model plus the step card. */
export async function runDatasetTool(name, input = {}, store = chatDatasetStore) {
  if (name === 'list_datasets') {
    const list = await store.list();
    return {data: {datasets: list.map(short), note: list.length ? undefined : 'The person has not imported any data yet. They can import a file under "My data".'},
      summary: `${list.length} datasets`};
  }
  if (name === 'describe_dataset') {
    const {meta, content} = await need(input.dataset_id, store, true);
    if (meta.kind === 'catalog') {
      return {data: {...short(meta), description: meta.description, source_url: meta.url || null}, summary: meta.name};
    }
    const rows = content.rows || [];
    const stats = Object.fromEntries((meta.mapping?.values || []).map(column => [column, columnStats(rows, column)]).filter(([, s]) => s));
    return {data: {...short(meta), first_rows: rows.slice(0, 5), value_summary: stats,
      text_preview: rows.length ? undefined : String(content.text || '').slice(0, 1200)}, summary: meta.name};
  }
  if (name === 'query_dataset') {
    const {meta, content} = await need(input.dataset_id, store);
    const rows = content.rows || [];
    const unknown = [...(input.where || []).map(r => r.column), input.sort?.column, ...(input.columns || [])]
      .filter(Boolean).find(column => !meta.fields.includes(column));
    if (unknown) throw new Error(`INVALID_INPUT|"${unknown}" is not a column of this dataset. Its columns are: ${meta.fields.join(', ')}.`);
    const result = queryRows(rows, input);
    const stats = Object.fromEntries((meta.mapping?.values || []).map(column => [column, columnStats(rows, column)]).filter(([, s]) => s));
    return {data: {dataset: meta.name, total_rows: rows.length, ...result, value_summary: stats},
      summary: `${result.matched} / ${rows.length} rows`};
  }
  if (name === 'write_dataset') {
    let fields = ['structure', 'name'], mapping = {structure: 'structure', name: 'name', values: []}, rows = [], kind = 'molecules';
    if (input.from_dataset_id) {
      const source = await need(input.from_dataset_id, store);
      const all = source.content.rows || [];
      const wanted = Array.isArray(input.keep_rows) && input.keep_rows.length
        ? input.keep_rows.map(n => all[Number(n) - 1]).filter(Boolean) : all;
      if (!wanted.length) throw new Error('INVALID_INPUT|None of those row numbers exist in that dataset.');
      fields = source.meta.fields; mapping = source.meta.mapping; kind = source.meta.kind; rows = wanted;
    } else {
      rows = (Array.isArray(input.rows) ? input.rows : []).map((row, i) => ({structure: String(row.structure || '').trim(), name: String(row.name || `MOL-${i + 1}`).trim()})).filter(r => r.structure);
      if (!rows.length) throw new Error('INVALID_INPUT|Give rows, or a from_dataset_id with the row numbers to keep.');
    }
    const record = makeDataset({name: input.name, kind, fields, mapping, rows, origin: 'agent',
      source: {filename: input.note || 'saved from chat', bytes: 0}});
    await store.save(record);
    return {data: {saved: true, dataset_id: record.meta.id, name: record.meta.name, rows: rows.length,
      note: 'The person sees it under "My data" and can open it in a tool.'}, summary: `${record.meta.name} · ${rows.length}`};
  }
  throw new Error(`Unknown data tool ${name}.`);
}

/** `dataset_id` on a calculation tool: the rows become its `molecules`. */
export async function moleculesFromDataset(id, store = chatDatasetStore) {
  const {meta, content} = await need(id, store);
  const molecules = datasetMolecules(content.rows || [], meta.mapping);
  if (!molecules.length) throw new Error('INVALID_INPUT|That dataset has no structures. describe_dataset shows what it holds.');
  return {molecules, meta};
}

export const datasetListText = (rows, mapping) => rowsToList(rows, mapping);

/** What an attached dataset adds to the message the model reads. */
export function attachmentPrefix(attached=[]){
 if(!attached.length)return '';
 const entries = attached.map(m => `"${m.name}" (id ${m.id}, ${m.kind === 'catalog' ? 'catalog reference only' : m.rowCount + ' rows'})`);
 const guidance = attached.some(m => m.kind === 'catalog')
   ? 'Use describe_dataset for sources. Query datasets that have rows.'
   : 'Read them with describe_dataset / query_dataset; do not ask for a paste. When editing a dataset molecule with MOSA, pass dataset_id and dataset_row.';
 return `[${attached.length>1?'Datasets':'Dataset'} the person attached: ${entries.join('; ')}. ${guidance}]\n`;
}

const ATTACH_RE=/^\[Datasets? the person attached: ([^\]]*)\]\n/;
/** Splits a sent message into the attachment note and what the person typed. */
export function splitAttachment(text){
 const match=typeof text==='string'&&text.match(ATTACH_RE);
 if(!match)return {note:'',body:text};
 const names=[...match[1].matchAll(/"([^"]+)"/g)].map(m=>m[1]);
 return {note:names.join('、'),body:text.slice(match[0].length)};
}
