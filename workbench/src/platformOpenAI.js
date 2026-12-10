import {previewHeaders} from './desktopPreview';
import {Stream} from 'openai/core/streaming';

export const platformOpenAIChanged = 'hulab-platform-openai-change';
export const platformOpenAIStatusURL = '/api/platform/openai';
export const platformOpenAISettingsURL = '/api/admin/openai';
export const platformOpenAINotConfigured = 'An administrator needs to configure OpenAI for this platform.';

export const platformOpenAIClient = {
  responses: {
    async *create(body, {signal} = {}) {
      signal?.throwIfAborted();
      const controller = new AbortController();
      const abort = () => controller.abort(signal.reason);
      signal?.addEventListener('abort', abort, {once:true});
      try {
        const payload = JSON.stringify(body);
        if (new TextEncoder().encode(payload).byteLength>2*1024*1024) throw new Error('Chat request is too large.');
        const response = await fetch(platformOpenAIStatusURL + '/responses', {
          method:'POST', credentials:'same-origin', signal:controller.signal,
          headers:{'Content-Type':'application/json', Accept:'text/event-stream', ...previewHeaders()},
          body:payload,
        });
        if (!response.ok) {
          const data = await response.json().catch(()=>null);
          throw new Error(data?.error || 'OpenAI could not complete this request.');
        }
        yield* Stream.fromSSEResponse(response, controller);
      } finally {
        signal?.removeEventListener('abort', abort);
      }
    },
  },
};
