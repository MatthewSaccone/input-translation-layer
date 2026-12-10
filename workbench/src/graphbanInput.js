export const GRAPHBAN_MAX_ROWS = 100;
const MAX_BYTES = 12000;

export function graphbanInput(text) {
  const smiles = String(text ?? '').replace(/\r\n?/g, '\n').trimEnd();
  const lines = smiles.split('\n');
  if (!lines.some(line => line.trim()) || lines.length > GRAPHBAN_MAX_ROWS) {
    throw new Error('Enter 1–100 SMILES, one per line.');
  }
  if (new TextEncoder().encode(smiles).length > MAX_BYTES) throw new Error('Keep the input under 12,000 bytes.');
  return smiles;
}

export function graphbanDatasetInput(record) {
  const column = record?.meta?.mapping?.structure;
  const rows = record?.content?.rows;
  if (!column || !Array.isArray(rows)) throw new Error('Choose a dataset with a SMILES column.');
  if (rows.length > GRAPHBAN_MAX_ROWS) throw new Error('Choose a dataset with up to 100 rows.');
  const values = rows.map(row => String(row[column] ?? '').trim());
  if (values.some(value => /\r|\n/.test(value))) throw new Error('Each dataset row must contain a single SMILES.');
  return graphbanInput(values.join('\n'));
}
