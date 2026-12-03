export function defaultTurnAction(turns, mode) {
  const last = turns?.at(-1);
  if (!last) return 'new';
  if (last.review?.request?.algorithm_id === 'rl_diffusion' && last.review.request.operation === 'train') return 'new';
  if (last.review?.eligible === true) return 'new';
  return ['local_ollama', 'openai_api'].includes(mode) ? 'followup' : 'replace';
}

export function displayCommand(text) {
  const value = text.trim().toLowerCase().replace(/[.!?]+$/, '');
  if (['show mac-amp preview', 'mac-amp preview', 'view mac-amp results table demonstration'].includes(value)) return 'mac_preview';
  if (['show saved result references', 'show previously viewed experiments'].includes(value)) return 'saved_references';
  if (['show previous rl-diffusion results', 'previous rl-diffusion results', 'inspect existing experiment results'].includes(value)) return 'previous_results';
  return null;
}

export function reviewIssues(data) {
  const issues = [
    ...(Array.isArray(data?.preview?.issues) ? data.preview.issues : []),
    ...(Array.isArray(data?.resource_issues) ? data.resource_issues : []),
  ];
  return [...new Set(issues.filter(x => typeof x === 'string' && x.trim()))];
}

export function reviewPresentation(data, { nativeEnabled = false } = {}) {
  const issues = reviewIssues(data);
  if (typeof data?.eligible !== 'boolean' || typeof data?.validation_valid !== 'boolean' || !data?.request || !data?.preview) {
    throw Error('Unexpected preview response');
  }
  if (data.request.algorithm_id === 'rl_diffusion' && data.request.operation === 'train') {
    return {
      kind: 'unsupported',
      eligible: false,
      canExecuteNative: false,
      issues: [],
      message: 'Training is not supported by the supplied RL-Diffusion inference demo.',
      next: 'Start a new request or consult the research team about training.',
    };
  }
  const allowedPreviewStatuses = [
    'config_preview_unverified',
    'resources_found_not_execution_verified',
    'review_preview_only',
    'native_ready',
  ];
  const hasResourceIssues = Array.isArray(data.resource_issues) && data.resource_issues.length > 0;
  if (data.eligible === true && data.validation_valid === true && !hasResourceIssues && allowedPreviewStatuses.includes(data.preview.status)) {
    return nativeEnabled
      ? {
          kind: 'native_ready',
          eligible: true,
          canExecuteNative: true,
          issues: [],
          message: 'Your request passed review and is ready for native execution.',
          next: 'Click "Run natively" to execute the algorithm and display its actual output.',
        }
      : {
          kind: 'reviewed',
          eligible: true,
          canExecuteNative: false,
          issues: [],
          message: 'Your request passed review, but native execution is not connected. No new results were produced.',
          next: '',
        };
  }
  if (data.eligible) throw Error('Inconsistent review response');
  const resourceBlocked = data.validation_valid === true && hasResourceIssues;
  return {
    kind: resourceBlocked ? 'resource_blocked' : 'clarification',
    eligible: false,
    canExecuteNative: false,
    issues,
    message: resourceBlocked
      ? 'Required resource metadata is missing or does not match this request.'
      : 'I need a little more information before the request can pass review.',
    next: resourceBlocked
      ? 'Check the resource selection under Advanced options.'
      : data.mode === 'offline_fixture'
        ? 'Enter a complete replacement example, or use Advanced options to retry.'
        : 'Reply with a clarification, or start a new chat for a different request.',
  };
}

export function recoveryState(record, expectedRevision) {
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 || !Number.isSafeInteger(record?.revision) || record.revision < expectedRevision || !Array.isArray(record.turns)) {
    throw Error('Unexpected conversation history');
  }
  return record.revision === expectedRevision ? 'unchanged' : 'changed';
}
