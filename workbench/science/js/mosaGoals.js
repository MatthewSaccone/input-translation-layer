// Goal presets shared by the MOSA page on the site and the desktop app's local run
// page (macos/Sources/HULab/MosaGoals.swift). Picking a goal fills the parameter
// table, so the common case needs no manual entry. Keep both lists in step.
export const MOSA_FIELDS = ['MW', 'LogP', 'QED', 'TPSA', 'HBD', 'HBA', 'RB'];
export const MOSA_GOAL_KINDS = ['around', 'increase', 'decrease', 'preserve'];

export const MOSA_GOALS = [
  {id: 'drug-like', needsSource: false,
   title: {en: 'Common drug-like range', zh: '常规类药区间'},
   detail: {en: 'Build from scratch inside the range typical of oral drugs.', zh: '从零开始，落在常见口服药物的性质区间。'},
   conditions: [{property: 'MW', goal: 'around', target: '350'}, {property: 'LogP', goal: 'around', target: '2.5'},
                {property: 'QED', goal: 'around', target: '0.7'}, {property: 'TPSA', goal: 'around', target: '75'}]},
  {id: 'fragment', needsSource: false,
   title: {en: 'Fragment-sized starting point', zh: '小分子片段起点'},
   detail: {en: 'Build from scratch, smaller and easier to extend later.', zh: '从零开始，体积更小、便于后续扩展。'},
   conditions: [{property: 'MW', goal: 'around', target: '200'}, {property: 'LogP', goal: 'around', target: '1.5'}]},
  {id: 'polar', needsSource: false,
   title: {en: 'Higher polarity range', zh: '更高极性区间'},
   detail: {en: 'Build from scratch towards a more polar combination.', zh: '从零开始，偏向极性更强的性质组合。'},
   conditions: [{property: 'MW', goal: 'around', target: '320'}, {property: 'LogP', goal: 'around', target: '1'},
                {property: 'TPSA', goal: 'around', target: '95'}, {property: 'HBD', goal: 'around', target: '2'}]},
  {id: 'more-polar', needsSource: true,
   title: {en: 'Raise polarity of a given molecule', zh: '在给定分子上提高极性'},
   detail: {en: 'Start from your molecule: lower LogP, raise TPSA.', zh: '以你给的分子为起点，降低 LogP、提高 TPSA。'},
   conditions: [{property: 'LogP', goal: 'decrease', target: ''}, {property: 'TPSA', goal: 'increase', target: ''}]},
  {id: 'grow', needsSource: true,
   title: {en: 'Extend a given molecule', zh: '在给定分子上扩展'},
   detail: {en: 'Start from your molecule: raise MW and HBD.', zh: '以你给的分子为起点，提高 MW 与 HBD。'},
   conditions: [{property: 'MW', goal: 'increase', target: ''}, {property: 'HBD', goal: 'increase', target: ''}]},
  {id: 'refine', needsSource: true,
   title: {en: 'Keep the size, raise QED', zh: '保持体积、提高 QED'},
   detail: {en: 'Start from your molecule with MW preserved.', zh: '以你给的分子为起点，MW 保持不变。'},
   conditions: [{property: 'QED', goal: 'increase', target: ''}, {property: 'MW', goal: 'preserve', target: ''}]},
  {id: 'custom', needsSource: false,
   title: {en: 'Custom', zh: '自定义'},
   detail: {en: 'Fill in the parameter table yourself.', zh: '自己填写参数表。'},
   conditions: [{property: 'QED', goal: 'around', target: '0.7'}]}
];

export const goalById = id => MOSA_GOALS.find(goal => goal.id === id) || MOSA_GOALS[0];

export function conditionSummary(condition, language = 'en') {
  const labels = {increase: {en: 'higher', zh: '提高'}, decrease: {en: 'lower', zh: '降低'},
                  preserve: {en: 'unchanged', zh: '保持不变'}};
  if (condition.goal === 'around') return `${condition.property} ≈ ${condition.target || '—'}`;
  return `${condition.property} ${labels[condition.goal]?.[language] || condition.goal}`;
}

/// Request rows in the shape the local runner and the CLI already read, one per candidate.
export function mosaRequestRows(form) {
  const goal = goalById(form.goal);
  // An editing goal, or an explicit edit mode, makes the given molecule the source.
  const source = (goal.needsSource || form.mosaMode === 'edit') ? String(form.input || '').trim() : '';
  const conditions = (form.conditions || []).map(condition => ({
    property: condition.property,
    goal: condition.goal === 'around' ? {around: Number(condition.target)} : condition.goal
  }));
  const count = Math.max(1, Math.min(16, Number(form.mosaCount ?? form.count) || 1));
  return Array.from({length: count}, (unused, index) => ({
    condition_id: `${goal.id}-${index + 1}`,
    task_mode: source ? 'edit' : 'de_novo',
    source: source || '<EMPTY>',
    conditions
  }));
}

/// The JSONL the desktop app and `hulab run mosa` read: one row per candidate.
export function mosaRequestJSONL(form, systemText) {
  return mosaRequestRows(form).map(row => JSON.stringify({
    condition_id: row.condition_id,
    task_mode: row.task_mode,
    messages: [{role: 'system', content: systemText},
               {role: 'user', content: JSON.stringify({source: row.source, conditions: row.conditions})}]
  })).join('\n') + '\n';
}
