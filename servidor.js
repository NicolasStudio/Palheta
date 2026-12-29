// Programa local do Caderno de cifras: abre a página e salva cada música num TXT em musicas/<etiqueta>/.
// Use pelo "Abrir Palheta.bat". Só atende este computador.
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { exec } = require("child_process");

const ROOT = __dirname;
const DIR = path.join(ROOT, "musicas");
const TRASH = path.join(DIR, "_excluidas");
const STATE = path.join(DIR, "_ajustes.json"); // favoritas, vezes tocada, tom escolhido...
const LIST = path.join(ROOT, "js", "musicas.js"); // gerado, para abrir o index.html sem o programa
const PORT = +process.env.PORT || 5510;
const NO_TAG = "Sem etiqueta";
const FIELDS = ["title", "artist", "key", "capo", "tuning", "tags", "link", "text"];
const LABELS = {
  id: "Id",
  title: "Nome",
  artist: "Artista",
  key: "Tom",
  capo: "Capotraste",
  tuning: "Afinação",
  tags: "Etiquetas",
  link: "Link",
};

const lower = (s) => s.toLocaleLowerCase("pt-BR");
const oneLine = (s) =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .trim();

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}

function readText(file) {
  const b = fs.readFileSync(file);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(b);
  } catch {
    return new TextDecoder("windows-1252").decode(b);
  }
}

const readState = () => (fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, "utf8")) : {});
const saveState = (s) => write(STATE, JSON.stringify(s, null, 2));

// Cabeçalho opcional ("Nome: ...") separado da cifra por uma linha "---".
function parse(raw, name, folder) {
  const o = { title: name, artist: "", key: "", capo: 0, tuning: "", tags: [], link: "", text: "" };
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const end = lines.findIndex((l) => /^---+\s*$/.test(l));
  const head = {};
  let ok = end > 0;
  for (const l of ok ? lines.slice(0, end) : []) {
    if (!l.trim()) continue;
    const m = /^\s*([^:]+?)\s*:\s*(.*?)\s*$/.exec(l);
    const k = m && Object.keys(LABELS).find((k) => lower(LABELS[k]) === lower(m[1]));
    if (k) head[k] = m[2];
    else ok = false;
  }
  if (ok) {
    for (const k of ["title", "artist", "key", "tuning", "link"]) if (head[k]) o[k] = head[k];
    o.capo = Math.min(11, parseInt(head.capo, 10) || 0);
    o.tags = (head.tags || "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    o.id = head.id;
  }
  o.text = (ok ? lines.slice(end + 1) : lines).join("\n").replace(/^\n+|\s+$/g, "");
  if (folder && folder !== NO_TAG && !o.tags.some((t) => lower(t) === lower(folder)))
    o.tags.unshift(folder);
  return o;
}

function format(o) {
  const v = { ...o, tags: o.tags.join(", ") };
  const head = Object.keys(LABELS).map((k) => (LABELS[k] + ": " + oneLine(v[k])).trim());
  return (head.join("\n") + "\n---\n" + o.text + "\n").replace(/\r?\n/g, "\r\n");
}

function readAll() {
  fs.mkdirSync(DIR, { recursive: true });
  const list = [];
  const seen = new Set();
  const visible = (e) => !/^[_.]/.test(e.name);
  const scan = (dir, folder) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true }).filter(visible)) {
      const file = path.join(dir, e.name);
      if (e.isDirectory() && !folder) scan(file, e.name);
      if (!e.isFile() || !/\.txt$/i.test(e.name)) continue;
      const o = parse(readText(file), e.name.replace(/\.txt$/i, ""), folder);
      // Arquivo criado à mão, ou copiado de outro: ganha um id próprio.
      if (!/^[\w-]{1,64}$/.test(o.id || "") || seen.has(o.id))
        o.id =
          "f" +
          crypto.createHash("sha1").update(path.relative(DIR, file)).digest("hex").slice(0, 12);
      seen.add(o.id);
      list.push({ file, folder, song: o });
    }
  };
  scan(DIR, "");
  return list;
}

function refreshList(all) {
  // Vão junto os ajustes que mudam como a música aparece (formas, tom, capotraste, rolagem).
  const st = readState();
  const songs = all.map(({ song }) => {
    const o = { ...song };
    for (const k of ["created", "pos", "tr", "capoAt", "speed"])
      if (st[song.id]?.[k] !== undefined) o[k] = st[song.id][k];
    return o;
  });
  const content =
    "// Gerado automaticamente a partir da pasta musicas/. Não edite aqui: edite os TXT.\n" +
    "// prettier-ignore\nconst MUSICAS = " +
    JSON.stringify(songs, null, 2) +
    ";\n";
  if (!fs.existsSync(LIST) || fs.readFileSync(LIST, "utf8") !== content) write(LIST, content);
}

function safeName(s, fallback) {
  const n = oneLine(String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, " "))
    .slice(0, 80)
    .replace(/^[_.\s]+|[.\s]+$/g, "");
  if (!n) return fallback;
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n) ? n + " (música)" : n;
}

function freeFile(dir, name, own) {
  for (let i = 1; ; i++) {
    const f = path.join(dir, name + (i > 1 ? ` (${i})` : "") + ".txt");
    if ((own && lower(f) === lower(own)) || !fs.existsSync(f)) return f;
  }
}

function saveSong(id, data, isNew) {
  const old = readAll().find((x) => x.song.id === id);
  if (!old && !isNew) return false;
  const song = {
    title: "",
    artist: "",
    key: "",
    capo: 0,
    tags: [],
    tuning: "",
    link: "",
    text: "",
    ...old?.song,
  };
  const extra = {};
  let changed = !old;
  for (const [k, v] of Object.entries(data)) {
    if (k === "id") continue;
    if (!FIELDS.includes(k)) extra[k] = v;
    else if (JSON.stringify(song[k]) !== JSON.stringify(v)) {
      song[k] = v;
      changed = true;
    }
  }
  if (changed) {
    song.id = id;
    song.tags = (Array.isArray(song.tags) ? song.tags : []).map(oneLine).filter(Boolean);
    song.text = String(song.text ?? "").replace(/[\u200b\u2060\ufeff]/g, "");
    const names = song.tags.map((t) => safeName(t, NO_TAG));
    // Continua na pasta atual se ela ainda for uma das etiquetas; senão vai para a primeira.
    let folder = names.find((n) => old && lower(n) === lower(old.folder)) || names[0] || NO_TAG;
    const dirs = fs.readdirSync(DIR, { withFileTypes: true }).filter((e) => e.isDirectory());
    folder = dirs.find((d) => lower(d.name) === lower(folder))?.name || folder;
    const file = freeFile(path.join(DIR, folder), safeName(song.title, "Sem nome"), old?.file);
    write(file, format(song));
    if (old && lower(old.file) !== lower(file)) fs.rmSync(old.file);
  }
  if (Object.keys(extra).length) {
    const st = readState();
    st[id] = { ...st[id], ...extra };
    saveState(st);
  }
  refreshList(readAll());
  return true;
}

function deleteSong(id) {
  const old = readAll().find((x) => x.song.id === id);
  if (old) {
    fs.mkdirSync(TRASH, { recursive: true });
    fs.renameSync(old.file, freeFile(TRASH, path.basename(old.file, path.extname(old.file))));
  }
  refreshList(readAll());
}

const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];

async function handle(req, res) {
  const origin = req.headers.origin;
  // O Live Server do VS Code (portas 55xx deste computador) também pode usar o programa.
  const live = /^http:\/\/(127\.0\.0\.1|localhost):55\d\d$/.test(origin || "");
  const send = (code, body, type = "application/json") => {
    if (live) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Methods", "GET, PUT, PATCH, DELETE");
    }
    res.writeHead(code, { "Content-Type": type + "; charset=utf-8", "Cache-Control": "no-store" });
    res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };
  // Impede que outros sites abertos no navegador leiam ou alterem as músicas.
  if (
    !HOSTS.includes(req.headers.host) ||
    (origin && !live && !HOSTS.includes(origin.replace("http://", "")))
  )
    return send(403, { error: "Acesso negado" });

  const url = decodeURIComponent(req.url.split("?")[0]);
  if (url === "/api/musicas" && req.method === "GET") {
    const all = readAll();
    const st = readState();
    refreshList(all);
    return send(
      200,
      all.map(({ song }) => ({ ...st[song.id], ...song })),
    );
  }
  const m = /^\/api\/musicas\/([\w-]{1,64})$/.exec(url);
  if (m && req.method === "DELETE") {
    deleteSong(m[1]);
    return send(200, {});
  }
  if (m && (req.method === "PUT" || req.method === "PATCH")) {
    const parts = [];
    let size = 0;
    for await (const c of req) {
      if ((size += c.length) > 2e6) return send(413, { error: "Música grande demais" });
      parts.push(c);
    }
    const ok = saveSong(
      m[1],
      JSON.parse(Buffer.concat(parts).toString("utf8")),
      req.method === "PUT",
    );
    return ok ? send(200, {}) : send(404, { error: "Música não encontrada" });
  }
  if (req.method === "OPTIONS") return send(200, {});
  if (req.method !== "GET") return send(405, {});
  const rel = url === "/" ? "index.html" : url.slice(1);
  if (
    !/^(index\.html|(css|js)\/[\w.-]+\.(css|js))$/.test(rel) ||
    !fs.existsSync(path.join(ROOT, rel))
  )
    return send(404, "Não encontrado", "text/plain");
  send(200, fs.readFileSync(path.join(ROOT, rel)), TYPES[path.extname(rel)]);
}

const open = () => process.env.NO_OPEN || exec(`start "" "http://127.0.0.1:${PORT}/"`);
const server = http.createServer((req, res) =>
  handle(req, res).catch((e) => {
    console.error("Erro:", e.message);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }),
);
server.on("error", (e) => {
  if (e.code !== "EADDRINUSE") throw e;
  console.log("O Palheta já está aberto em outra janela. Abrindo a página...");
  open();
});
server.listen(PORT, "127.0.0.1", () => {
  refreshList(readAll());
  console.log(`Palheta aberto em http://127.0.0.1:${PORT}/`);
  console.log("Deixe esta janela aberta enquanto usa o Palheta. Para encerrar, feche-a.");
  open();
});
