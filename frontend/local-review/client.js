const root = '/local-review-api';
const idPattern = /^[0-9a-f]{32}$/;
const checkedId = id => {
  if (!idPattern.test(id)) throw new Error('Invalid review job ID');
  return id;
};

export function createReviewClient(fetcher = globalThis.fetch) {
  async function request(path, options = {}) {
    const response = await fetcher(root + path, { cache: 'no-store', credentials: 'omit', ...options });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(typeof data?.detail === 'string' ? data.detail : `HTTP ${response.status}`);
    if (data === null) throw new Error('Invalid review API response');
    return data;
  }

  const demoWrite = (path, body) => request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Review-Mode': 'demo' },
    body: JSON.stringify(body),
  });

  return {
    nativeAlgorithms: () => request('/native/algorithms'),
    nativePreview: payload => request('/native/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Review-Mode': 'native' },
      body: JSON.stringify(payload),
    }),
    nativeRun: payload => request('/native/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Review-Mode': 'native' },
      body: JSON.stringify(payload),
    }),
    nativeRuns: (limit = 50) => request(`/native/runs?limit=${encodeURIComponent(limit)}`),
    nativeGetRun: runId => request(`/native/runs/${encodeURIComponent(runId)}`),
    demoWorkflows: () => request('/demo-workflows'),
    demoWorkflow: id => request(`/demo-workflows/${checkedId(id)}`),
    createDemoWorkflow: template => demoWrite('/demo-workflows', { template }),
    demoWorkflowAction: (id, revision, action) => demoWrite(`/demo-workflows/${checkedId(id)}/action`, { revision, action }),
    localResourceInventory: () => request('/resources/inventory'),
    algorithmRegistry: () => request('/algorithms/registry'),
    experimentActivity: () => request('/experiments/activity'),
    experimentResults: () => request('/experiments/results'),
    saveExperimentReview: (run_id, revision, label, note) => request('/experiments/review-notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Review-Mode': 'notes' },
      body: JSON.stringify({ run_id, revision, label, note }),
    }),
    rlDiffusionInterfaceReview: () => request('/integrations/rl-diffusion/interface-review'),
    standaloneExperiments: () => request('/experiments/standalone'),
    snapshotStandaloneExperiments: () => request('/experiments/standalone/snapshot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Review-Mode': 'inventory' },
    }),
    rlDiffusionRuns: () => request('/integrations/rl-diffusion/runs'),
    rlDiffusionStatus: () => request('/integrations/rl-diffusion/status'),
    macAmpStatus: () => request('/integrations/mac-amp/status'),
    health: () => request('/health'),
    jobs: () => request('/jobs'),
    resources: () => request('/resources'),
    job: id => request(`/jobs/${checkedId(id)}`),
    timeline: id => request(`/jobs/${checkedId(id)}/timeline`),
    cancel: id => request(`/jobs/${checkedId(id)}/cancel-mock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Review-Mode': 'mock' },
    }),
    events: id => request(`/jobs/${checkedId(id)}/events`),
    results: id => request(`/jobs/${checkedId(id)}/results`),
    conversations: () => request('/conversations'),
    conversation: id => request(`/conversations/${checkedId(id)}`),
    observationReferences: id => request(`/conversations/${checkedId(id)}/observation-references`),
    attachObservationReference: (id, run_id, token) => request(`/conversations/${checkedId(id)}/observation-references`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Review-Mode': 'reference' },
      body: JSON.stringify({ run_id, token }),
    }),
    createConversation: () => request('/conversations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Review-Mode': 'mock' },
    }),
    turn: (id, revision, prompt, resource_refs, action) => request(`/conversations/${checkedId(id)}/turns`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Review-Mode': 'mock' },
      body: JSON.stringify({ revision, prompt, resource_refs, action }),
    }),
    approve: (id, revision) => request(`/conversations/${checkedId(id)}/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Review-Mode': 'mock' },
      body: JSON.stringify({ revision }),
    }),
    capabilities: () => request('/chat/capabilities'),
    preview: (prompt, resource_refs = []) => request('/chat/preview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Review-Mode': 'mock' },
      body: JSON.stringify({ prompt, resource_refs }),
    }),
    queue: id => request(`/chat/previews/${checkedId(id)}/queue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Review-Mode': 'mock' },
    }),
    complete: id => request(`/jobs/${checkedId(id)}/complete-mock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Review-Mode': 'mock' },
    }),
  };
}
