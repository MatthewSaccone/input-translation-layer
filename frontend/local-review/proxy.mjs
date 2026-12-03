import http from 'node:http';

export const FRONTEND_PORT = 5173;
export const BACKEND_PORT = 8765;
const prefix = '/local-review-api';
const readPath = /^\/(?:demo-workflows(?:\/[0-9a-f]{32})?|health|resources(?:\/inventory)?|algorithms\/registry|integrations\/(?:mac-amp|rl-diffusion)\/status|integrations\/rl-diffusion\/(?:runs|interface-review)|experiments\/(?:standalone|results|activity)|conversations(?:\/[0-9a-f]{32}(?:\/observation-references)?)?|chat\/capabilities|jobs(?:\/[0-9a-f]{32}(?:\/(?:events|results|timeline))?)?)$/;
const writePath = /^\/(?:demo-workflows(?:\/[0-9a-f]{32}\/action)?|experiments\/(?:standalone\/snapshot|review-notes)|jobs\/[0-9a-f]{32}\/(?:complete-mock|cancel-mock)|chat\/previews\/[0-9a-f]{32}\/queue|chat\/preview|conversations(?:\/[0-9a-f]{32}\/(?:turns|approve|observation-references))?)$/;

// A narrowly scoped, loopback-only bridge. Never forward cookies, credentials,
// arbitrary URLs, or the incoming Host/Origin verbatim. Only chat preview and conversation turn/approval routes accept bounded JSON.
export function createReviewProxy({frontendPort = FRONTEND_PORT, backendPort = BACKEND_PORT} = {}) {
  const frontendHost = `127.0.0.1:${frontendPort}`;
  const backendHost = `127.0.0.1:${backendPort}`;
  const origin = `http://${frontendHost}`;
  return (req, res, next) => {
    const url = req.url || '';
    if (!url.startsWith(prefix)) return next();
    const fail = (code, detail) => {
      if (res.headersSent) return res.destroy();
      res.writeHead(code, {'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(JSON.stringify({detail}));
    };
    if (req.headers.host !== frontendHost) return fail(400, 'Loopback Host required');
    if ((req.headers.origin !== undefined && req.headers.origin !== origin) ||
        ['cross-site','same-site'].includes(req.headers['sec-fetch-site'])) return fail(403, 'Foreign origin rejected');
    const path = url.slice(prefix.length);
    const read = req.method === 'GET' && readPath.test(path);
    const write = req.method === 'POST' && writePath.test(path);
    if (!read && !write) return fail(404, 'Review endpoint not found');
    const demo = /^\/demo-workflows(?:\/[0-9a-f]{32}\/action)?$/.test(path);
    const bodyAllowed = write && (demo || ['/chat/preview','/experiments/review-notes'].includes(path) || /^\/conversations\/[0-9a-f]{32}\/(?:turns|approve|observation-references)$/.test(path));
    const length = req.headers['content-length'] ?? '0';
    if (req.headers['transfer-encoding'] !== undefined) return fail(400, 'Chunked body not supported');
    if (bodyAllowed) {
      if (!/^\d+$/.test(length) || Number(length)<1 || Number(length)>16384) return fail(400,'JSON body must be 1–16384 bytes');
      if (String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!=='application/json') return fail(415,'JSON required');
    } else if (length !== '0') return fail(400,'Request body not supported');
    const mode = demo ? 'demo' : /^\/conversations\/[0-9a-f]{32}\/observation-references$/.test(path) ? 'reference' : path === '/experiments/standalone/snapshot' ? 'inventory' : path === '/experiments/review-notes' ? 'notes' : 'mock';
    if (write && (req.headers.origin !== origin || req.headers['x-review-mode'] !== mode)) return fail(403, `Explicit same-origin ${mode} mode required`);
    const headers = {host:backendHost,accept:'application/json'};
    if (req.headers.origin) headers.origin = `http://${backendHost}`;
    if (write) {headers['x-review-mode']=mode; headers['content-length']=length;}
    if (bodyAllowed) headers['content-type']='application/json';
    const upstream = http.request({hostname:'127.0.0.1', port:backendPort, path, method:req.method, headers, timeout:bodyAllowed?110000:['/algorithms/registry','/resources/inventory'].includes(path)?15000:5000}, reply => {
      if (!String(reply.headers['content-type'] || '').startsWith('application/json')) {
        reply.resume(); return fail(502, 'Unexpected review API response');
      }
      res.writeHead(reply.statusCode || 502, {'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      reply.on('error', () => res.destroy());
      reply.pipe(res);
    });
    upstream.on('timeout', () => upstream.destroy(new Error('timeout')));
    upstream.on('error', () => fail(503, 'Local review API unavailable. Start the backend on port 8765.'));
    res.on('close', () => { if (!res.writableEnded) upstream.destroy(); });
    if (bodyAllowed) {req.on('aborted',()=>upstream.destroy());req.pipe(upstream);} else upstream.end();
  };
}
