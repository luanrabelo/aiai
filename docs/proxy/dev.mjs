// Servidor local: serve docs/ e o mesmo worker em /api/iucn.
// Uso: node docs/proxy/dev.mjs   (porta: PORT=8080)
import http from "node:http";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import worker from "./worker.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const docs = path.join(here, "..");
// A key e o cache ficam na raiz do projeto, fora de docs/, que é a pasta publicada.
const root = path.join(docs, "..");
const port = Number(process.env.PORT) || 8080;

// Guarda as respostas da IUCN em disco por 30 dias: ela limita o número de consultas.
const cacheDir = path.join(root, ".cache");
await mkdir(cacheDir, { recursive: true });
const cacheFile = (key) => path.join(cacheDir, `${createHash("sha1").update(key).digest("hex")}.json`);
const STORE = {
  async get(key) {
    try {
      const file = cacheFile(key);
      if (Date.now() - (await stat(file)).mtimeMs > 30 * 24 * 3600 * 1000) return null;
      return JSON.parse(await readFile(file, "utf8"));
    } catch { return null; }
  },
  put: (key, value) => writeFile(cacheFile(key), JSON.stringify(value)),
};

const env = { LOCAL: "1", STORE, IUCN_API_KEY: process.env.IUCN_API_KEY };
try {
  const vars = await readFile(path.join(root, ".dev.vars"), "utf8");
  env.IUCN_API_KEY ||= /^IUCN_API_KEY=(.+)$/m.exec(vars)?.[1].trim();
} catch {}
if (!env.IUCN_API_KEY) console.warn("Aviso: IUCN_API_KEY ausente. Crie .dev.vars na raiz do projeto.");

const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml" };

http
  .createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://localhost:${port}`);
      if (url.pathname.startsWith("/api/")) {
        const out = await worker.fetch(new Request(url, { method: req.method }), env);
        const headers = Object.fromEntries(out.headers);
        // Permite páginas abertas por outro servidor deste computador (Live Server etc.).
        const { origin } = req.headers;
        if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin || "")) headers["access-control-allow-origin"] = origin;
        res.writeHead(out.status, headers);
        return res.end(await out.text());
      }
      const name = decodeURIComponent(url.pathname);
      const file = path.join(docs, name.endsWith("/") ? `${name}index.html` : name);
      if (!file.startsWith(docs + path.sep) || /[\\/]\./.test(path.relative(docs, file))) throw new Error("fora de docs");
      const body = await readFile(file);
      const type = types[path.extname(file)] || "application/octet-stream";
      res.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-cache" });
      res.end(body);
    } catch {
      res.writeHead(404).end("Não encontrado");
    }
  })
  .listen(port, "127.0.0.1", () => console.log(`weBIRD em http://localhost:${port}`));
