// ---- Música: acordes, tom, leitura da cifra. Funções puras. ----
const NS = "C C# D D# E F F# G G# A A# B".split(" "),
  NF = "C Db D Eb E F Gb G Ab A Bb B".split(" ");
const PC = (n) =>
  (({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 })[n[0]] +
    (n[1] === "#" ? 1 : n[1] === "b" ? -1 : 0) +
    12) %
  12;
const EXT = "[#b]?\\d{1,2}[+\\-M]?";
const CH = new RegExp(
  "^([A-G][#b]?)((?:maj|min|m|M|dim|aug|sus|add|º|°|ø|Δ|\\+|-|" +
    EXT +
    "|\\((?:" +
    EXT +
    "|maj|M|sus|add|[/,])*\\)|/" +
    EXT +
    ")*)(?:/([A-G][#b]?))?$",
);
const parseChord = (s) => {
  const m = s.length < 17 && CH.exec(s);
  return m ? { root: m[1], q: m[2], bass: m[3] } : null;
};
const mod = (n) => ((n % 12) + 12) % 12;
const FLAT = new Set(["F", "Bb", "Eb", "Ab", "Db", "Dm", "Gm", "Cm", "Fm", "Bbm", "Ebm"]);
function shiftKey(k, n) {
  const p = parseChord(k);
  if (!p) return k;
  const m = /^m(?!aj)/.test(p.q) ? "m" : "",
    pc = mod(PC(p.root) + n);
  if (!mod(n)) return p.root + m;
  return (FLAT.has(NF[pc] + m) && !(m && pc === 3) ? NF : NS)[pc] + m;
}
function shiftChord(s, n, key) {
  if (!mod(n)) return s;
  const p = parseChord(s);
  if (!p) return s;
  const N = FLAT.has(shiftKey(key, n)) ? NF : NS;
  return N[mod(PC(p.root) + n)] + p.q + (p.bass ? "/" + N[mod(PC(p.bass) + n)] : "");
}
function chordItems(line) {
  const out = [];
  let n = 0;
  for (const m of line.matchAll(/\S+/g)) {
    let t = m[0],
      c = m.index;
    if (parseChord(t)) {
      out.push({ c, s: t, k: 1 });
      n++;
      continue;
    }
    const a = /^([(|]*)(.*?)([)|,.:*]*)$/.exec(t);
    if (a[2] && parseChord(a[2])) {
      if (a[1]) out.push({ c, s: a[1] });
      out.push({ c: c + a[1].length, s: a[2], k: 1 });
      if (a[3]) out.push({ c: c + a[1].length + a[2].length, s: a[3] });
      n++;
      continue;
    }
    if (/^([|:()\-–.,/%*]+|\(?\d+x\)?|\(?x\d+\)?|[A-Za-zÀ-ú]{3,}:)$/i.test(t)) {
      out.push({ c, s: t });
      continue;
    }
    return null;
  }
  return n ? out : null;
}
// Linha de afinação ("Afinação: D A D G B E", ou só as seis notas de uma afinação comum).
const TUNINGS = [
  ["Padrão", "E A D G B E"],
  ["Meio tom abaixo", "Eb Ab Db Gb Bb Eb"],
  ["Um tom abaixo", "D G C F A D"],
  ["Drop D", "D A D G B E"],
  ["Drop C#", "C# G# C# F# A# D#"],
  ["Drop C", "C G C F A D"],
  ["Drop B", "B F# B E G# C#"],
  ["DADGAD", "D A D G A D"],
  ["Sol aberto", "D G D G B D"],
  ["Ré aberto", "D A D F# A D"],
];
function tuningOf(line) {
  const l = line.replace(/[\u200b\u2060\ufeff]/g, "").trim(),
    m = /^\(?(?:afina[çc][ãa]o|tuning)(?:\s*[:=–-]\s*|\s+)(.*?)\)?$/i.exec(l),
    s = m ? m[1] : l,
    n = s.toLowerCase().split(/[\s,-]+/);
  if (m && (/^\S+\s*[:=–-]/.test(l) || (n.length === 6 && n.every((x) => /^[a-g][#b]?$/.test(x)))))
    return s;
  return TUNINGS.some(([, t]) => t.toLowerCase() === n.join(" ")) ? s : null;
}
const isTab = (l) => /^\s*[A-Ga-g][#b]?\s*[|:].*-/.test(l) || /-{4,}.*\d|\d.*-{4,}/.test(l);
function parseSong(text) {
  const L = text
      .replace(/\r/g, "")
      .replace(/[\u200b\u2060\ufeff]/g, "") // caracteres invisíveis de textos copiados de sites
      .replace(/\t/g, "    ")
      .replace(/\u00a0/g, " ")
      .split("\n")
      .map((l) => l.trimEnd()),
    out = [];
  for (let i = 0; i < L.length; i++) {
    let l = L[i];
    if (!l) {
      if (out.length && out.at(-1).t !== "gap") out.push({ t: "gap" });
      continue;
    }
    if (/^\{.*\}$/.test(l)) continue;
    const sec = /^\s*\[([^\]]+)\]\s*/.exec(l);
    if (sec && !parseChord(sec[1])) {
      out.push({ t: "sec", s: sec[1] });
      l = l.slice(sec[0].length);
      if (!l) continue;
    }
    if (isTab(l)) {
      const p = out.at(-1);
      if (p && p.t === "tab") p.l.push(l);
      else out.push({ t: "tab", l: [l] });
      continue;
    }
    if (/\[[A-G][^\]]*\]/.test(l)) {
      let ly = "";
      const it = [];
      for (const p of l.split(/(\[[^\]]+\])/)) {
        const c = /^\[(.+)\]$/.exec(p);
        if (c && parseChord(c[1])) {
          const z = it.at(-1);
          if (z && z.c + z.s.length >= ly.length) ly = ly.padEnd(z.c + z.s.length + 1);
          it.push({ c: ly.length, s: c[1], k: 1 });
        } else ly += p;
      }
      if (it.length) {
        out.push({ t: "ch", it, ly });
        continue;
      }
    }
    const it = tuningOf(l) === null && chordItems(l);
    if (it) {
      const x = L[i + 1] || "";
      if (x && !isTab(x) && !chordItems(x) && !/^\s*\[[^\]]+\]/.test(x) && !/^\{/.test(x)) {
        out.push({ t: "ch", it, ly: x });
        i++;
      } else out.push({ t: "ch", it, ly: "" });
    } else out.push({ t: "ch", it: [], ly: l });
  }
  while (out.length && out.at(-1).t === "gap") out.pop();
  return out;
}
const chordsOf = (b) => [
  ...new Set(b.flatMap((x) => (x.it ? x.it.filter((i) => i.k).map((i) => i.s) : []))),
];
// Transpõe mantendo as colunas e quebra acorde + letra juntos na largura da tela
function layout(it, ly, cols, f) {
  let end = 0,
    first = true;
  const P = it.map((x, i) => {
    const s = x.k ? f(x.s) : x.s,
      p = it[i - 1],
      glued = p && p.c + p.s.length === x.c;
    const c = first ? x.c : glued ? end : Math.max(x.c, end + 1);
    first = false;
    end = c + s.length;
    return { c, s, k: x.k };
  });
  const total = Math.max(end, ly.length),
    rows = [];
  let a = 0;
  do {
    let p = total;
    if (total - a > cols) {
      p = a + cols;
      for (let t = a + cols; t > a + cols / 3; t--)
        if (
          (t >= ly.length || ly[t - 1] === " ") &&
          !P.some((x) => x.c < t && x.c + x.s.length > t)
        ) {
          p = t;
          break;
        }
    }
    rows.push({
      it: P.filter((x) => x.c >= a && x.c < p).map((x) => ({ ...x, c: x.c - a })),
      ly: ly.slice(a, p),
    });
    a = p;
  } while (a < total);
  return rows;
}
// ---- Posições no braço ----
const TUN = [4, 9, 2, 7, 11, 4];
function tones(q) {
  const t = new Set([0]);
  let s = q.replace(/[()]/g, "/"),
    third = 4,
    fifth = 7;
  if (/º|°|dim/.test(s)) return new Set([0, 3, 6, 9]);
  if (/ø/.test(s)) return new Set([0, 3, 6, 10]);
  if (/^(m(?!aj)|min|-)/.test(s)) {
    third = 3;
    s = s.replace(/^(min|m|-)/, "");
  }
  if (/7M|M7|maj|7\+|Δ|M9/.test(s)) {
    t.add(11);
    if (/(maj|M)9/.test(s)) t.add(2);
    s = s.replace(/maj[79]?|7M|M[79]|7\+|Δ/g, "/");
  }
  if (/aug|^\+/.test(s)) fifth = 8;
  if (/^5$/.test(s)) return new Set([0, 7]);
  if (/sus(?!\d)/.test(s)) third = 5;
  for (const m of s.matchAll(/([#b]?)(\d{1,2})([+\-]?)/g)) {
    const d = m[1] === "#" || m[3] === "+" ? 1 : m[1] === "b" || m[3] === "-" ? -1 : 0;
    if (m[2] === "2") third = 2;
    else if (m[2] === "4") d ? t.add(6) : (third = 5);
    else if (m[2] === "5") fifth = 7 + d;
    else if (m[2] === "6") t.add(9);
    else if (m[2] === "7") t.add(10);
    else if (m[2] === "9") t.add(2 + d);
    else if (m[2] === "11") t.add(5 + d);
    else if (m[2] === "13") t.add(9 + d);
  }
  t.add(third);
  t.add(fifth);
  return t;
}
const DICT = {};
const spec = (s) => {
  const p = parseChord(s);
  if (!p) return null;
  const r = PC(p.root),
    iv = [...tones(p.q)].sort((a, b) => a - b);
  return { r, iv, b: p.bass ? PC(p.bass) : r };
};
const skey = (o) => o.r + "|" + o.iv + "|" + o.b;
for (const e of "C:x32010 D:xx0232 E:022100 F:133211 G:320003 A:x02220 B:x24442 Am:x02210 Bm:x24432 Cm:x35543 Dm:xx0231 Em:022000 Fm:133111 F#m:244222 Gm:355333 G7:320001 C7:x32310 D7:xx0212 E7:020100 A7:x02020 B7:x21202 Am7:x02010 Dm7:xx0211 Em7:020000 Bm7:x20202 F7M:xx3210 C7M:x32000 G7M:320002 D7M:xx0222 A7M:x02120 D/F#:200232 G/B:x20003 G4/B:x2001x C/G:332010 D4:xx0233 A4:x02230 E4:022200 C9:x32030 D9:xx0230 A9:x02200 F#:244322 Bb:x13331 C#m:x46654 G#m:466444 Ab:466544 Eb:x68886 C#:x46664 Am/G:3x2210 Bm7(b5):x2323x Bb7M:x13231 Cm7:x35343 Fm7:131111 Gm7:353333 F#m7:242222".split(
  " ",
)) {
  const i = e.lastIndexOf(":");
  DICT[skey(spec(e.slice(0, i)))] = [...e.slice(i + 1)].map((c) => (c === "x" ? -1 : +c));
}
function hand(v) {
  const f = v.filter((x) => x > 0);
  if (!f.length) return { n: 0 };
  const lo = Math.min(...f),
    a = v.indexOf(lo),
    b = v.lastIndexOf(lo);
  if (b > a && v.slice(a, b + 1).every((x) => x >= lo))
    return { n: 1 + f.filter((x) => x > lo).length, bar: [lo, a, b] };
  return { n: f.length };
}
// Power chord: tônica, quinta e oitava em cordas vizinhas, com a tônica na 6ª, 5ª ou 4ª corda.
function powerShapes(r) {
  const at = (s) => {
      const n = mod(r - TUN[s]),
        v = Array(6).fill(-1);
      v[s] = n;
      v[s + 1] = n + 2;
      v[s + 2] = n + (s === 2 ? 3 : 2);
      return { v, n, s };
    },
    // Primeiro a forma fechada (dedo 1 na tônica); a de corda solta vem logo depois.
    rank = (x) => (!x.n ? 9 : x.n + (x.s === 2 ? 12 : 0)),
    L = [0, 1, 2].map(at).sort((a, b) => rank(a) - rank(b)),
    two = [...L[0].v]; // a primeira forma sem a oitava
  two[L[0].s + 2] = -1;
  return [...L.map((x) => x.v), two];
}
const VC = {};
function voicings(name) {
  const o = spec(name);
  if (!o) return [];
  const k = skey(o),
    p = parseChord(name);
  // "9" é muito tocado sem a terça, com pestana a partir da 5ª corda (Bb9 = x13311).
  if (p.q === "9" && o.b === o.r && !VC[k + "|9"]) {
    const n = mod(o.r - TUN[1]),
      out = [...voicings(p.root + "add9")],
      v = [-1, n, n + 2, n + 2, n, n];
    if (!out.some((x) => x.join() === v.join())) out.splice(DICT[k] || n > 6 ? 1 : 0, 0, v);
    VC[k + "|9"] = out;
  }
  if (p.q === "9" && VC[k + "|9"]) return VC[k + "|9"];
  if (VC[k]) return VC[k];
  if (o.iv.join() === "0,7" && o.b === o.r) return (VC[k] = powerShapes(o.r));
  const all = new Set(o.iv.map((i) => mod(o.r + i))),
    need = new Set(all);
  all.add(o.b);
  if (o.iv.length > 3) need.delete(mod(o.r + 7));
  need.add(o.b);
  const res = new Map();
  for (let b = 1; b <= 10; b++) {
    const opt = TUN.map((t) => {
      const r = [-1];
      for (const f of [0, b, b + 1, b + 2, b + 3]) if (all.has(mod(t + f))) r.push(f);
      return r;
    });
    const go = (i, v) => {
      if (i === 6) {
        const on = v.flatMap((f, s) => (f < 0 ? [] : [s]));
        if (on.length < 4) return;
        const got = new Set(on.map((s) => mod(TUN[s] + v[s])));
        if (mod(TUN[on[0]] + v[on[0]]) !== o.b) return;
        for (const n of need) if (!got.has(n)) return;
        const h = hand(v);
        if (h.n > 4) return;
        const gaps = on.at(-1) - on[0] + 1 - on.length;
        if (gaps > 1) return;
        const f = v.filter((x) => x > 0),
          lo = f.length ? Math.min(...f) : 0,
          hi = f.length ? Math.max(...f) : 0;
        const open = v.filter((x) => x === 0).length;
        const s =
          on.length * 2 -
          gaps * 5 -
          h.n * 1.2 -
          (hi - lo) * 1.5 -
          lo * 0.7 -
          (open && hi > 3 ? 3 + open * (lo > 4 ? 3 : 1) : 0) -
          (5 - on.at(-1)) * 1.5;
        const key = v.join();
        if (!res.has(key)) res.set(key, { v: [...v], s });
        return;
      }
      for (const f of opt[i]) {
        v.push(f);
        go(i + 1, v);
        v.pop();
      }
    };
    go(0, []);
  }
  const L = [...res.values()].sort((a, b) => b.s - a.s),
    out = DICT[k] ? [DICT[k]] : [];
  for (const x of L) {
    if (out.length >= 5) break;
    if (out.every((y) => y.filter((f, i) => f !== x.v[i]).length >= 3)) out.push(x.v);
  }
  return (VC[k] = out);
}
