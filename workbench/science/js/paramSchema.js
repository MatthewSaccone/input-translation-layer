// Run parameters of a model, from its manifest (science/models/<id>/model.json).
// One small JSON Schema subset, read the same way by `hulab run`, the agent tools and
// (later) the app's generic run form, so a range is written once. Supported:
//   type: integer | number | string | boolean
//   minimum, maximum, enum, maxLength, default
//   x-max-of: "<other key>"   clamp to that parameter's value (batch ≤ count)
//   x-enum-from, x-unit, title, description: hints for the app and the agent
export const PARAMETER_TYPES = ['integer', 'number', 'string', 'boolean'];

/** `batch_size` → `--batch-size`, the runner's and the CLI's flag. */
export const flagName = key => '--' + key.replace(/_/g, '-');

/** Problems with a schema itself, as sentences; empty when it is usable. */
export function schemaProblems(schema) {
  const problems = [];
  if (!schema || schema.type !== 'object' || typeof schema.properties !== 'object') return ['parameters must be {"type":"object","properties":{…}}'];
  for (const [key, spec] of Object.entries(schema.properties)) {
    if (!/^[a-z][a-z0-9_]*$/.test(key)) problems.push(`parameter "${key}" must be snake_case`);
    if (!PARAMETER_TYPES.includes(spec?.type)) { problems.push(`parameter "${key}" has unsupported type ${spec?.type}`); continue; }
    for (const bound of ['minimum', 'maximum']) if (spec[bound] !== undefined && !Number.isFinite(spec[bound])) problems.push(`parameter "${key}" ${bound} must be a number`);
    if (spec.enum !== undefined && (!Array.isArray(spec.enum) || !spec.enum.length)) problems.push(`parameter "${key}" enum must be a non-empty list`);
    if (spec['x-max-of'] !== undefined && !schema.properties[spec['x-max-of']]) problems.push(`parameter "${key}" x-max-of names an unknown parameter`);
    if (spec.default !== undefined) {
      try { checkValue(key, spec, spec.default, flagName); } catch (error) { problems.push(`parameter "${key}" default: ${error.message}`); }
    }
  }
  for (const key of schema.required || []) if (!schema.properties[key]) problems.push(`required parameter "${key}" is not defined`);
  return problems;
}

function checkValue(key, spec, raw, label) {
  const name = label(key);
  if (spec.type === 'integer' || spec.type === 'number') {
    const value = typeof raw === 'number' ? raw : Number(String(raw).trim());
    if (String(raw).trim() === '' || !Number.isFinite(value) || (spec.type === 'integer' && !Number.isInteger(value))) {
      throw new Error(`${name} must be ${spec.type === 'integer' ? 'a whole number' : 'a number'}.`);
    }
    const {minimum: min, maximum: max} = spec;
    if ((min !== undefined && value < min) || (max !== undefined && value > max)) {
      throw new Error(min !== undefined && max !== undefined ? `${name} must be between ${min} and ${max}.`
        : min !== undefined ? `${name} must be at least ${min}.` : `${name} must be at most ${max}.`);
    }
    if (spec.enum && !spec.enum.includes(value)) throw new Error(`${name} must be one of ${spec.enum.join(', ')}.`);
    return value;
  }
  if (spec.type === 'boolean') {
    if (typeof raw === 'boolean') return raw;
    if (['true', 'false'].includes(String(raw))) return String(raw) === 'true';
    throw new Error(`${name} must be true or false.`);
  }
  const value = String(raw);
  if (spec.maxLength !== undefined && value.length > spec.maxLength) throw new Error(`${name} is too long (at most ${spec.maxLength} characters).`);
  if (spec.enum && !spec.enum.includes(value)) throw new Error(`${name} must be one of ${spec.enum.join(', ')}.`);
  return value;
}

/**
 * Checks raw values (strings from a command line, or JSON values) against the schema
 * and fills defaults. Throws an Error naming the first bad value. Keys keep the
 * schema's order; parameters with neither a value nor a default are left out.
 */
export function readParams(schema, raw = {}, {label = flagName} = {}) {
  const out = {};
  for (const [key, spec] of Object.entries(schema?.properties || {})) {
    const given = raw[key];
    if (given === undefined || given === null) {
      if (spec.default !== undefined) out[key] = spec.default;
      else if ((schema.required || []).includes(key)) throw new Error(`Missing ${label(key)}.`);
      continue;
    }
    out[key] = checkValue(key, spec, given, label);
  }
  for (const [key, spec] of Object.entries(schema?.properties || {})) {
    const limit = spec['x-max-of'];
    if (limit && out[key] !== undefined && out[limit] !== undefined) out[key] = Math.min(out[key], out[limit]);
  }
  return out;
}

/** Checked values → the runner's flags, in schema order. */
export function paramArgs(schema, values) {
  const args = [];
  for (const key of Object.keys(schema?.properties || {})) {
    if (values[key] === undefined) continue;
    args.push(flagName(key), String(values[key]));
  }
  return args;
}
