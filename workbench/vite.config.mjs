import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cpSync, createReadStream, existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
// The built-in structure library lives in science/structures (domain data, kept out of public/).
// It is still served at <base>/structures/ in dev and copied to dist/client/structures on build.
const structuresDir = path.join(root, "science", "structures");

function scienceStructures() {
  let outDir;
  return {
    name: "hulab-science-structures",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const base = server.config.base || "/";
        const url = decodeURIComponent((req.url || "").split("?")[0]);
        if (!url.startsWith(base + "structures/")) return next();
        const file = path.join(structuresDir, url.slice((base + "structures/").length));
        if (!file.startsWith(structuresDir + path.sep) || !existsSync(file) || !statSync(file).isFile()) return next();
        const type = { ".json": "application/json", ".md": "text/markdown; charset=utf-8", ".pdb": "text/plain; charset=utf-8" }[path.extname(file)];
        if (type) res.setHeader("Content-Type", type);
        createReadStream(file).pipe(res);
      });
    },
    writeBundle() {
      cpSync(structuresDir, path.join(outDir, "structures"), { recursive: true });
    },
  };
}

export default defineConfig({
  build: {
    outDir: "dist/client",
  },
  optimizeDeps: {
    include: ["react", "react-dom/client"],
  },
  server: {
    host: "127.0.0.1",
    strictPort: true,
    warmup: {
      clientFiles: ["./src/main.jsx"],
    },
  },
  plugins: [react(), scienceStructures()],
});
