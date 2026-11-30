const root = '/local-review-api';
const idPattern = /^[0-9a-f]{32}$/;
const checkedId = id => {if (!idPattern.test(id)) throw new Error('Invalid review job ID');return id;};
export function createReviewClient(fetcher = globalThis.fetch) {
  async function request(path, options = {}) {
    const response = await fetcher(root+path, {cache:'no-store', credentials:'omit', ...options});
    const data = await response.json().catch(()=>null);
    if (!response.ok) throw new Error(typeof data?.detail === 'string' ? data.detail : `HTTP ${response.status}`);
    if (data === null) throw new Error('Invalid review API response');
    return data;
  }
  return {
    health:()=>request('/health'), jobs:()=>request('/jobs'), resources:()=>request('/resources'),
    job:id=>request(`/jobs/${checkedId(id)}`),
    events:id=>request(`/jobs/${checkedId(id)}/events`),
    results:id=>request(`/jobs/${checkedId(id)}/results`),
    capabilities:()=>request('/chat/capabilities'),
    preview:(prompt,resource_refs=[])=>request('/chat/preview',{method:'POST',headers:{'Content-Type':'application/json','X-Review-Mode':'mock'},body:JSON.stringify({prompt,resource_refs})}),
    queue:id=>request(`/chat/previews/${checkedId(id)}/queue`,{method:'POST',headers:{'X-Review-Mode':'mock'}}),
    complete:id=>request(`/jobs/${checkedId(id)}/complete-mock`,{method:'POST',headers:{'X-Review-Mode':'mock'}}),
  };
}
