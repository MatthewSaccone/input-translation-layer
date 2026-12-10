// Local UI preview only. No native desktop relay, real authentication, model
// execution, external provider proxy, or arbitrary backend forwarding.
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {readOnlyRoute} from './review-preview-routes.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.VITE_TEST_REPOSITORY = 'true';
process.env.VITE_DESKTOP_PREVIEW = 'true';
process.env.VITE_LOCAL_REVIEW = 'true';
const server = await createServer({root, configFile:path.join(root,'vite.config.mjs'),
  cacheDir:path.join(root,'node_modules','.vite-local-review'),
  server:{host:'127.0.0.1',port:4173,strictPort:true,cors:false,
    fs:{strict:true,allow:[root],deny:['.env','.env.*','*.{crt,pem,key}','**/.git/**','**/credentials*','**/secrets*']}},
  plugins:[{name:'hulab-local-review-preview',configureServer(vite){
    vite.middlewares.use((req,res,next)=>{readOnlyRoute(req,res,next).catch(()=>{
      if(!res.headersSent){res.writeHead(503,{'Content-Type':'application/json'});res.end('{"error":"Local review summary unavailable"}');}
      else res.destroy();
    });});
  }}],
});
await server.listen();
console.log('HU LAB local UI preview (no scientific execution or real authentication): http://127.0.0.1:4173/');
