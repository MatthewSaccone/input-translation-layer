// The project: the handful of facts a researcher would otherwise retype at the
// start of every chat — what the target is, what they are trying to improve, the
// thresholds they judge by, and which dataset is the one in play.
//
// Phase 3 of the expert-workflow design. Kept in localStorage (small, one record);
// datasets stay flat and are referenced by id, as decided in phase 1.
import {useEffect, useState} from 'react';

export const KEY = 'hu-project';
export const EVENT = 'hu-project-change';
export const MAX_METRICS = 6;
/** Which way is better for a metric. */
export const DIRECTIONS = ['lower', 'higher'];

export const blankProject = (now = Date.now()) => ({
  name: '', target: '', goal: '', metrics: [], defaultDatasetId: '', notes: '', updatedAt: now,
});

export function readProject(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage?.getItem(KEY) || 'null');
    if (saved && typeof saved === 'object') return {...blankProject(saved.updatedAt || 0), ...saved,
      metrics: Array.isArray(saved.metrics) ? saved.metrics.slice(0, MAX_METRICS) : []};
    // The prototype kept only a name; carry it over so nothing is lost.
    const legacy = storage?.getItem('hu-project-name');
    return legacy ? {...blankProject(0), name: legacy} : blankProject(0);
  } catch { return blankProject(0); }
}

export function writeProject(project, storage = globalThis.localStorage) {
  const next = {...project, updatedAt: Date.now()};
  try { storage?.setItem(KEY, JSON.stringify(next)); } catch { /* still applies to this visit */ }
  globalThis.dispatchEvent?.(new CustomEvent(EVENT, {detail: next}));
  return next;
}

export const isEmptyProject = project => !project?.name?.trim() && !project?.target?.trim()
  && !project?.goal?.trim() && !project?.notes?.trim() && !(project?.metrics || []).length;

/** A metric row the person can judge a result by: "cLogP, lower is better, ≤ 4". */
export const blankMetric = () => ({name: '', direction: 'lower', threshold: ''});
export const cleanMetrics = metrics => (metrics || [])
  .map(m => ({name: String(m.name || '').trim(), direction: DIRECTIONS.includes(m.direction) ? m.direction : 'lower', threshold: String(m.threshold ?? '').trim()}))
  .filter(m => m.name).slice(0, MAX_METRICS);

/**
 * The project as the lines the agent reads at the start of every chat. Returns ''
 * when there is nothing to say, so an empty project adds nothing to the prompt.
 */
export function projectContext(project, datasets = []) {
  if (isEmptyProject(project)) return '';
  const lines = [];
  if (project.name?.trim()) lines.push(`- Project: ${project.name.trim()}`);
  if (project.target?.trim()) lines.push(`- Target: ${project.target.trim()}`);
  if (project.goal?.trim()) lines.push(`- What they are trying to do: ${project.goal.trim()}`);
  for (const metric of cleanMetrics(project.metrics)) {
    lines.push(`- Judge by ${metric.name}: ${metric.direction} is better${metric.threshold ? `, their limit is ${metric.threshold}` : ''}.`);
  }
  const main = datasets.find(d => d.id === project.defaultDatasetId);
  if (main) lines.push(`- Their main dataset is "${main.name}" (id ${main.id}, ${main.rowCount} rows). Use it when they say "my compounds" or name no dataset.`);
  if (project.notes?.trim()) lines.push(`- They also said: ${project.notes.trim()}`);
  if (!lines.length) return '';
  return ['## This project', ...lines,
    '- These are the person\'s own settings, not results. Apply the thresholds when you judge or rank something, say when a number is outside one, and do not treat a threshold as a measurement.',
  ].join('\n');
}

export function useProject() {
  const [project, setProject] = useState(() => readProject());
  useEffect(() => {
    const onChange = event => setProject(event.detail || readProject());
    const onStorage = event => { if (event.key === KEY) setProject(readProject()); };
    globalThis.addEventListener?.(EVENT, onChange);
    globalThis.addEventListener?.('storage', onStorage);
    return () => { globalThis.removeEventListener?.(EVENT, onChange); globalThis.removeEventListener?.('storage', onStorage); };
  }, []);
  return [project, next => setProject(writeProject(next))];
}
