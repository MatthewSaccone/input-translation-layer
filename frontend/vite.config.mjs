import {defineConfig} from 'vite';
import {fileURLToPath} from 'node:url';
import {createReviewProxy, FRONTEND_PORT} from './local-review/proxy.mjs';

export default defineConfig({
  envDir: false,
  envPrefix: [],
  server: {host:'127.0.0.1', port:FRONTEND_PORT, strictPort:true, fs:{strict:true, allow:[fileURLToPath(new URL('.', import.meta.url))]}},
  plugins:[{name:'local-review-api', configureServer(server) {
    server.middlewares.use(createReviewProxy());
  }}],
});
