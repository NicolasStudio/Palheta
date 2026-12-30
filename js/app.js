{
  const $ = (i) => document.getElementById(i),
    esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const ls = {
    get(k, d) {
      try {
        return JSON.parse(localStorage.getItem("cad-" + k)) ?? d;
      } catch {
        return d;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem("cad-" + k, JSON.stringify(v));
      } catch {}
    },
  };
  const STAR =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.3l-5.7 3.2 1.2-6.4L2.8 9.7l6.4-.8z"/></svg>';
  const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`,
    EDIT = icon("M4 20h4L19 9l-4-4L4 16z"),
    DEL = icon("M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"),
    SUN = icon(
      "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M5 19l1.500-1.500M17.500 6.500L19 5",
    ),
    MOON = icon("M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z"),
    PICK = "M50 104C35 104 5 52 5 25C5 9 25 4 50 4C75 4 95 9 95 25C95 52 65 104 50 104Z";
  const EX = {
    id: "exemplo",
    title: "Ciranda, cirandinha",
    artist: "Cantiga popular",
    key: "C",
    capo: 0,
    tags: [],
    text: `[Primeira parte]
C                G7
Ciranda, cirandinha
                 C
Vamos todos cirandar
C                 G7
Vamos dar a meia-volta
                   C
Volta e meia vamos dar

[Segunda parte]
C                 G7
O anel que tu me deste
                   C
Era vidro e se quebrou
C                    G7
O amor que tu me tinhas
                   C
Era pouco e se acabou`,
  };
  let db = null,
    songs = [],
    state = "load",
    cur = null,
    blocks = [],
    tag = "",
    tuning = "",
    fav = false,
    noCapo = false,
    easy = false,
    draft = null,
    editId = null,
    saveBusy = false,
    // Site publicado (GitHub Pages): só para ver e tocar; cadastrar e editar é no computador.
    published =
      !window.claude &&
      location.protocol !== "file:" &&
      !["localhost", "127.0.0.1"].includes(location.hostname),
    onlyHere = false; // sem o programa, o que é salvo fica só no navegador
  const chain = {};
  const write = (id, fn) => (chain[id] = (chain[id] || Promise.resolve()).catch(() => {}).then(fn));
  const find = (id) => songs.find((s) => s.id === id) || (id === "exemplo" ? EX : null);
  function patch(s, o) {
    Object.assign(s, o);
    if (s === EX || !db) return;
    write(s.id, () => db.doc("songs/" + s.id).update(o)).catch(() => {
      $("s-note").textContent = "Não consegui salvar esse ajuste.";
    });
  }
  const keyOf = (s, b) =>
    s.key && parseChord(s.key) ? s.key : chordsOf(b || parseSong(s.text || ""))[0] || "C";

  // ---- desenhos ----
  function diag(name, i = 0) {
    const V = voicings(name),
      v = V[i % (V.length || 1)];
    let g = `<text x="42" y="13" text-anchor="middle" font-size="15" font-weight="700" fill="var(--ch)">${esc(name)}</text>`;
    if (!v)
      return `<svg class="dg" viewBox="-7 0 91 112">${g}<text x="42" y="60" text-anchor="middle" font-size="11" fill="var(--dim)">sem desenho</text></svg>`;
    const f = v.filter((x) => x > 0),
      hi = Math.max(0, ...f),
      b = hi <= 4 ? 1 : Math.min(...f),
      X = (s) => 17 + s * 11,
      Y = (n) => 32 + n * 17.5;
    for (let n = 0; n < 5; n++)
      g += `<path d="M17 ${Y(n)}H72" stroke="var(--ink)" stroke-width="${n === 0 && b === 1 ? 3.5 : 1}"/>`;
    for (let s = 0; s < 6; s++) g += `<path d="M${X(s)} 32V${Y(4)}" stroke="var(--ink)"/>`;
    if (b > 1) g += `<text x="-7" y="${Y(0.5) + 4}" font-size="11" fill="var(--ink)">${b}ª</text>`;
    const h = hand(v);
    if (h.bar)
      g += `<path d="M${X(h.bar[1])} ${Y(h.bar[0] - b + 0.5)}H${X(h.bar[2])}" stroke="var(--ink)" stroke-width="9" stroke-linecap="round"/>`;
    v.forEach(
      (x, s) =>
        (g +=
          x > 0
            ? `<circle cx="${X(s)}" cy="${Y(x - b + 0.5)}" r="4.8" fill="var(--ink)"/>`
            : `<text x="${X(s)}" y="27" text-anchor="middle" font-size="10" fill="var(--dim)">${x ? "×" : "○"}</text>`),
    );
    return `<svg class="dg" viewBox="-7 0 91 112" role="img" aria-label="Acorde ${esc(name)}">${g}</svg>`;
  }
  let dicI = 0;
  function neck() {
    const el = $("neck"),
      W = el.clientWidth,
      H = el.clientHeight;
    if (!W) return;
    const name = $("dic").value.trim(),
      V = voicings(name),
      v = V[dicI % (V.length || 1)];
    $("dicmsg").textContent = !name
      ? ""
      : v
        ? "Notas: " + noteNames(name)
        : "Não conheço esse acorde";
    const n = W < 600 ? 5 : W < 950 ? 8 : 12,
      f = (v || []).filter((x) => x > 0),
      b = f.length && Math.max(...f) > n ? Math.min(...f) : 1,
      L = 46,
      fw = (W - L) / n,
      Y = (s) => H - 22 - (s * (H - 44)) / 5;
    let g = "";
    for (let i = 0; i < n; i++) {
      const no = b + i,
        cx = L + fw * (i + 0.5);
      if ([3, 5, 7, 9, 15].includes(no))
        g += `<circle cx="${cx}" cy="${H / 2}" r="8" fill="#d9cbb8" opacity=".55"/>`;
      if (no === 12)
        g += `<circle cx="${cx}" cy="${H / 3.1}" r="8" fill="#d9cbb8" opacity=".55"/><circle cx="${cx}" cy="${H - H / 3.1}" r="8" fill="#d9cbb8" opacity=".55"/>`;
      g += `<path d="M${L + fw * (i + 1)} 0V${H}" stroke="#20120b" stroke-width="7"/><path d="M${L + fw * (i + 1) - 1} 0V${H}" stroke="#c9c5be" stroke-width="3"/>`;
    }
    g +=
      b === 1
        ? `<path d="M${L - 4} 0V${H}" stroke="#f3ead9" stroke-width="9"/>`
        : `<text x="${L + 8}" y="15" fill="#fff" font-size="13">${b}ª</text>`;
    for (let s = 0; s < 6; s++) {
      const w = 3.6 - s * 0.45;
      g += `<path d="M0 ${Y(s) + 2.5}H${W}" stroke="#1c0f08" stroke-width="${w}" opacity=".5"/><path d="M0 ${Y(s)}H${W}" stroke="${s < 3 ? "#d8b270" : "#e8e6e2"}" stroke-width="${w}" opacity="${v && v[s] < 0 ? 0.35 : 1}"/>`;
    }
    if (v)
      v.forEach((x, s) => {
        const note = NS[mod(TUN[s] + x)];
        if (x > 0) {
          const cx = L + fw * (x - b + 0.5);
          g += `<circle cx="${cx}" cy="${Y(s)}" r="${Math.min(13, (H - 44) / 10 - 1)}" fill="#ffd91a"/><text x="${cx}" y="${Y(s) + 5}" text-anchor="middle" font-size="13" font-weight="700" fill="#161311">${note}</text>`;
        } else
          g += `<circle cx="18" cy="${Y(s)}" r="11" fill="#3a2318"/><text x="18" y="${Y(s) + 5}" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">${x ? "×" : note}</text>`;
      });
    el.innerHTML = g;
  }
  const KINDS = [
    ["", "maior"],
    ["m", "menor"],
    ["7", "7"],
    ["m7", "m7"],
    ["7M", "7M"],
    ["4", "4"],
    ["9", "9"],
    ["6", "6"],
    ["m6", "m6"],
    ["5", "5"],
    ["º", "º"],
    ["m7(b5)", "m7(b5)"],
    ["7(9)", "7(9)"],
    ["5+", "5+"],
  ];
  function noteNames(n) {
    const p = parseChord(n),
      o = spec(n),
      N = p.root.includes("b") || p.root === "F" ? NF : NS,
      a = o.iv.map((i) => N[mod(o.r + i)]);
    if (p.bass && !a.includes(p.bass)) a.push(p.bass + " (baixo)");
    return a.join(" ");
  }
  function dic() {
    const name = $("dic").value.trim(),
      p = parseChord(name),
      V = p ? voicings(name) : [];
    if (dicI >= V.length) dicI = 0;
    $("roots").innerHTML = NS.map(
      (n) => `<button data-r="${n}" aria-pressed="${!!p && PC(p.root) === PC(n)}">${n}</button>`,
    ).join("");
    $("kinds").innerHTML = KINDS.map(
      ([q, t]) =>
        `<button data-q="${q}" aria-pressed="${!!p && !p.bass && p.q === q}">${t}</button>`,
    ).join("");
    $("pos").innerHTML = V.map(
      (_, i) =>
        `<button data-i="${i}" aria-pressed="${i === dicI}" aria-label="Posição ${i + 1}">${diag(name, i)}</button>`,
    ).join("");
    neck();
  }
  $("dic").oninput = () => {
    dicI = 0;
    dic();
  };
  $("chords").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const d = b.dataset,
      p = parseChord($("dic").value.trim()) || { root: "C", q: "" },
      box = b.parentElement,
      at = [...box.children].indexOf(b);
    if (d.r) {
      $("dic").value = d.r + p.q;
      dicI = 0;
    } else if ("q" in d) {
      $("dic").value = p.root + d.q;
      dicI = 0;
    } else dicI = +d.i;
    dic();
    box.children[at]?.focus({ preventScroll: true });
  };
  const neckRO = new ResizeObserver(neck);
  neckRO.observe($("neck"));

  // ---- lista ----
  const norm = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const STD = "Afinação padrão";
  function tuningName(s) {
    const t = norm(s.tuning).trim();
    if (!t) return STD;
    const hit = TUNINGS.find(
      ([n, notes]) => t === norm(n) || t.replace(/[\s,-]+/g, " ").includes(norm(notes)),
    );
    return !hit ? s.tuning.trim() : hit[0] === "Padrão" ? STD : hit[0];
  }
  // Acordes como aparecem na tela da música, e se algum usa pestana (4 cordas ou mais).
  const INFO = new WeakMap();
  function info(s) {
    const k = [s.text, s.key, s.tr, s.capo, s.capoAt, JSON.stringify(s.pos)].join("|"),
      old = INFO.get(s);
    if (old?.k === k) return old;
    const B = parseSong(s.text || ""),
      key = keyOf(s, B),
      n = (s.tr || 0) + (s.capo || 0) - (s.capoAt ?? s.capo ?? 0),
      chords = [...new Set(chordsOf(B).map((c) => shiftChord(c, n, key)))],
      barre = chords.some((c) => {
        const v = voicings(c)[posOf(c, s.pos || {})],
          h = v && hand(v);
        return !!h?.bar && h.bar[2] - h.bar[1] >= 3;
      }),
      o = {
        k,
        chords,
        easy: chords.length > 0 && !barre,
        real: shiftKey(key, (s.capo || 0) + (s.tr || 0)),
        capo: s.capoAt ?? s.capo ?? 0,
      };
    INFO.set(s, o);
    return o;
  }
  const capoText = (n) => (n ? `Capo ${n}ª casa` : "Sem capo");
  // Destaque: a última música tocada, com o primeiro acorde dela na palheta.
  function hero() {
    const s = songs.reduce(
      (a, b) => (!a || (b.last || b.created || 0) > (a.last || a.created || 0) ? b : a),
      null,
    );
    $("hero").hidden = !s;
    if (!s) return;
    const I = info(s),
      c = I.chords[0],
      v = c && voicings(c)[posOf(c, s.pos || {})];
    let g = `<text x="50" y="${v ? 19 : 48}" text-anchor="middle" font-size="${v ? 9 : 24}" font-weight="800" fill="var(--draw)">${esc(c || I.real)}</text>`;
    if (v) {
      const f = v.filter((x) => x > 0),
        b = Math.max(0, ...f) <= 4 ? 1 : Math.min(...f),
        X = (n) => 30 + n * 8,
        Y = (n) => 24 + n * 11,
        h = hand(v);
      for (let i = 0; i < 6; i++)
        g += `<path d="M${X(i)} 24V68" stroke="var(--draw)" stroke-width=".7"/>`;
      for (let i = 0; i < 5; i++)
        g += `<path d="M30 ${Y(i)}H70" stroke="var(--draw)" stroke-width="${!i && b === 1 ? 2 : 0.7}"/>`;
      if (b > 1)
        g += `<text x="25" y="${Y(0.5) + 2}" text-anchor="end" font-size="6" font-weight="700" fill="var(--draw)">${b}ª</text>`;
      if (h.bar)
        g += `<path d="M${X(h.bar[1])} ${Y(h.bar[0] - b + 0.5)}H${X(h.bar[2])}" stroke="var(--draw)" stroke-width="7" stroke-linecap="round"/>`;
      v.forEach((x, i) => {
        if (x > 0) g += `<circle cx="${X(i)}" cy="${Y(x - b + 0.5)}" r="3.6" fill="var(--draw)"/>`;
      });
    }
    $("hero").innerHTML =
      `<div class="in"><svg viewBox="0 0 100 108" aria-hidden="true"><path d="${PICK}" fill="var(--pick)"/><g transform="rotate(-9 50 50)">${g}</g></svg><p>${s.last ? "Tocada por último" : "Adicionada por último"}</p><h1>${esc(s.title)}</h1><p><b>${esc(s.artist || "Sem artista")}</b> · Tom ${esc(I.real)} · ${capoText(I.capo)}</p><a class="btn" href="#m-${esc(s.id)}">Tocar agora</a></div>`;
  }
  function chips() {
    const T = [...new Set(songs.flatMap((s) => s.tags || []))].sort(),
      U = [...new Set(songs.map(tuningName))].sort(
        (a, b) => (b === STD) - (a === STD) || (a > b ? 1 : -1),
      ),
      mixed = (f) => songs.some(f) && !songs.every(f),
      hasCapo = mixed((s) => !info(s).capo),
      hasEasy = mixed((s) => info(s).easy);
    if (!T.includes(tag)) tag = "";
    if (U.length < 2 || !U.includes(tuning)) tuning = "";
    if (!hasCapo) noCapo = false;
    if (!hasEasy) easy = false;
    const chip = (k, t, on) => `<button data-k="${k}" aria-pressed="${!!on}">${t}</button>`,
      // Listas: não ocupam mais espaço quando aparecem estilos ou afinações novas.
      pick = (k, all, L, now, has) =>
        `<select data-k="${k}" aria-label="${all}"${now ? ' class="on"' : ""}><option value="">${all}</option>${L.map(
          (v) =>
            `<option value="${esc(v)}"${v === now ? " selected" : ""}>${esc(v)} (${songs.filter((s) => has(s, v)).length})</option>`,
        ).join("")}</select>`;
    $("tags").innerHTML = !songs.length
      ? ""
      : (T.length
          ? pick("tag", "Todos os estilos", T, tag, (s, v) => (s.tags || []).includes(v))
          : "") +
        (U.length > 1
          ? pick("tuning", "Todas as afinações", U, tuning, (s, v) => tuningName(s) === v)
          : "") +
        chip("fav", "Favoritas", fav) +
        (hasCapo ? chip("capo", "Sem capotraste", noCapo) : "") +
        (hasEasy ? chip("easy", "Sem pestana", easy) : "") +
        (tag || tuning || fav || noCapo || easy
          ? '<button data-k="clear" class="clear" aria-label="Limpar filtros">Limpar</button>'
          : "");
  }
  function home() {
    const raw = $("q").value.trim(),
      q = norm(raw),
      so = $("sort").value,
      words = raw.split(/\s+/),
      // "Am7" ou "Dm C": procura músicas que usam esses acordes.
      byChord = !!raw && words.every((w) => parseChord(w));
    hero();
    chips();
    let L = songs.filter(
      (s) =>
        (!q ||
          norm(s.title + " " + s.artist + (byChord ? "" : " " + s.text)).includes(q) ||
          (byChord && words.every((w) => info(s).chords.includes(w)))) &&
        (!tag || (s.tags || []).includes(tag)) &&
        (!fav || s.fav) &&
        (!tuning || tuningName(s) === tuning) &&
        (!noCapo || !info(s).capo) &&
        (!easy || info(s).easy),
    );
    const az = (a, b) => String(a.title).localeCompare(b.title, "pt-BR");
    L.sort((a, b) =>
      so === "title"
        ? az(a, b)
        : so === "artist"
          ? String(a.artist || "").localeCompare(b.artist || "", "pt-BR") || az(a, b)
          : (b[so] || 0) - (a[so] || 0) || az(a, b),
    );
    const M = $("msg");
    M.hidden = false;
    if (state === "load") M.textContent = "Carregando suas músicas…";
    else if (state === "err")
      M.textContent =
        "Não consegui abrir suas músicas salvas agora. Confira se você está conectado na sua conta e recarregue a página.";
    else if (!songs.length) {
      M.textContent =
        "Você ainda não tem músicas aqui. Clique em “Nova música” e cole a primeira cifra. Enquanto isso, teste com este exemplo:";
      L = [EX];
    } else if (!L.length) M.textContent = "Nenhuma música com essa busca e esses filtros.";
    else M.hidden = true;
    if (state !== "ok") L = [];
    $("list").innerHTML = L.map((s) => {
      const I = info(s),
        id = esc(s.id),
        t = esc(s.title),
        more = I.chords.length > 6 ? "  …" : "";
      return `<li><span class="key${I.real.length > 2 ? " long" : ""}" title="Tom ${esc(I.real)}"><svg viewBox="0 0 100 108" aria-hidden="true"><path d="${PICK}"/></svg><b>${esc(I.real)}</b></span><a class="song" href="#m-${id}"><strong>${t}</strong><span class="dim">${esc(s.artist || "Sem artista")} · ${s === EX ? "exemplo" : s.plays ? `tocada ${+s.plays}×` : "nova"}</span></a><span class="cs">${esc(I.chords.slice(0, 6).join("  "))}${more}</span><span class="k"><b>${capoText(I.capo)}</b><span class="dim">${esc(tuningName(s))}</span></span>${s === EX ? "" : `<div class="acts"><button class="star ic" data-f="${id}" aria-pressed="${!!s.fav}" aria-label="Favorita: ${t}" title="Favorita">${STAR}</button>${published ? "" : `<a class="btn ic" href="#editar-${id}" aria-label="Editar: ${t}" title="Editar">${EDIT}</a><button class="ic" data-x="${id}" aria-label="Excluir: ${t}" title="Excluir">${DEL}</button>`}</div>`}</li>`;
    }).join("");
  }
  $("q").oninput = home;
  $("sort").value = ls.get("sort", "plays");
  $("sort").onchange = () => {
    ls.set("sort", $("sort").value);
    home();
  };
  // A barra é redesenhada a cada mudança; o foco volta para o mesmo filtro.
  function refilter(k) {
    home();
    ($("tags").querySelector(`[data-k="${k}"]`) || $("tags").firstElementChild)?.focus({
      preventScroll: true,
    });
  }
  $("tags").onchange = (e) => {
    const { k } = e.target.dataset;
    if (k === "tag") tag = e.target.value;
    else tuning = e.target.value;
    refilter(k);
  };
  $("tags").onclick = (e) => {
    const k = e.target.closest("button")?.dataset.k;
    if (!k) return;
    if (k === "clear") {
      tag = tuning = "";
      fav = noCapo = easy = false;
    } else if (k === "fav") fav = !fav;
    else if (k === "capo") noCapo = !noCapo;
    else easy = !easy;
    refilter(k);
  };
  async function remove(id) {
    await write(id, () => db.doc("songs/" + id).delete());
    songs = songs.filter((s) => s.id !== id);
  }
  $("list").onclick = async (e) => {
    const x = e.target.closest("[data-x]");
    if (x) {
      // O primeiro toque pede confirmação; sem o segundo, volta ao normal.
      if (!x.classList.contains("sure")) {
        const label = x.getAttribute("aria-label");
        x.classList.add("sure");
        x.textContent = "Confirmar";
        x.setAttribute("aria-label", "Confirmar exclusão");
        setTimeout(() => {
          x.classList.remove("sure");
          x.innerHTML = DEL;
          x.setAttribute("aria-label", label);
        }, 4000);
        return;
      }
      x.disabled = true;
      try {
        await remove(x.dataset.x);
        home();
      } catch {
        x.disabled = false;
        $("msg").hidden = false;
        $("msg").textContent = "Não consegui excluir. Tente de novo.";
      }
      return;
    }
    const b = e.target.closest("[data-f]");
    if (b) {
      const s = find(b.dataset.f);
      patch(s, { fav: !s.fav });
      home();
    }
  };

  // ---- música ----
  let size = ls.get("size", 16),
    two = ls.get("two", false),
    noTab = ls.get("notab", false),
    pop = null,
    popI = 0,
    playT = 0;
  const capoNow = () => cur.capoAt ?? cur.capo ?? 0,
    shift = () => (cur.tr || 0) + (cur.capo || 0) - capoNow();
  function sheet() {
    if (!cur) return;
    const el = $("sheet"),
      key = keyOf(cur, blocks),
      n = shift(),
      f = (c) => shiftChord(c, n, key);
    el.style.fontSize = size + "px";
    el.classList.toggle("two", two && innerWidth >= 900);
    const p = document.createElement("span");
    p.textContent = "0".repeat(50);
    p.style.cssText = "position:absolute;visibility:hidden";
    el.append(p);
    const cw = p.getBoundingClientRect().width / 50;
    p.remove();
    const isTwo = el.classList.contains("two"),
      cols = Math.max(
        16,
        Math.floor((isTwo ? (el.clientWidth - 40) / 2 : el.clientWidth) / cw) - 1,
      );
    el.innerHTML = blocks
      .map((b) => {
        if (b.t === "gap") return '<div class="g"> </div>';
        if (b.t === "sec") return `<h2>${esc(b.s)}</h2>`;
        if (b.t === "tab") {
          if (noTab) return "";
          let o = "";
          const w = Math.max(...b.l.map((l) => l.length));
          for (let a = 0; a < w; a += cols)
            o += `<div class="g tab">${b.l.map((l) => esc(l.slice(a, a + cols))).join("\n")}\n </div>`;
          return o;
        }
        return layout(b.it, b.ly, cols, f)
          .map((r) => {
            let o = "",
              at = 0;
            for (const x of r.it) {
              o += " ".repeat(Math.max(0, x.c - at));
              o += x.k ? `<button data-c="${esc(x.s)}">${esc(x.s)}</button>` : esc(x.s);
              at = x.c + x.s.length;
            }
            return `<div class="g">${o}${r.it.length && r.ly.trim() ? "\n" : ""}${r.ly.trim() || !r.it.length ? esc(r.ly) : ""}</div>`;
          })
          .join("");
      })
      .join("");
    $("shapes").innerHTML = [...new Set(chordsOf(blocks).map(f))]
      .map(
        (c) =>
          `<button data-c="${esc(c)}" aria-label="Ver ${esc(c)}">${diag(c, posOf(c))}</button>`,
      )
      .join("");
    const real = shiftKey(key, (cur.capo || 0) + (cur.tr || 0)),
      cp = capoNow(),
      hasTab = blocks.some((b) => b.t === "tab");
    $("s-meta").textContent = [
      cur.artist,
      "Tom " + real,
      cp ? `capotraste na ${cp}ª casa, acordes em ${shiftKey(key, n)}` : "",
      cur.tuning ? "Afinação: " + cur.tuning : "",
    ]
      .filter(Boolean)
      .join(" · ");
    $("o-tom").innerHTML =
      `<b>${esc(real)}</b>${cur.tr ? (cur.tr > 0 ? "+" : "−") + Math.abs(cur.tr) / 2 + " tom" : "original"}`.replace(
        ".",
        ",",
      );
    $("o-capo").innerHTML = `<b>${cp ? cp + "ª casa" : "Sem"}</b>capotraste`;
    $("o-size").innerHTML = `<b>${size}</b>letra`;
    $("o-speed").innerHTML = `<b>${cur.speed || 2}</b>rolagem`;
    $("two").setAttribute("aria-pressed", two);
    $("two").textContent = two ? "Uma coluna" : "Duas colunas";
    $("tabs").hidden = !hasTab;
    $("tabs").textContent = noTab ? "Mostrar tablaturas" : "Esconder tablaturas";
    $("tabs").setAttribute("aria-pressed", noTab);
    $("s-note").textContent =
      hasTab && !noTab && mod(n) ? "As tablaturas continuam no tom original." : "";
  }
  // Posição escolhida para o acorde nesta música.
  const posOf = (c, pos = cur?.pos) =>
    Math.max(
      0,
      voicings(c).findIndex((v) => v.join() === pos?.[c]),
    );
  function openSong(s) {
    cur = s;
    blocks = parseSong(s.text || "");
    $("s-title").textContent = s.title;
    $("s-star").innerHTML = STAR;
    $("s-star").hidden = s === EX;
    $("s-star").setAttribute("aria-pressed", !!s.fav);
    $("s-edit").hidden = published || s === EX;
    $("s-edit").href = "#editar-" + s.id;
    const ok = /^https:\/\//.test(s.link || "");
    $("s-link").hidden = !ok;
    if (ok) $("s-link").href = s.link;
    sheet();
  }
  $("s-star").onclick = () => {
    patch(cur, { fav: !cur.fav });
    $("s-star").setAttribute("aria-pressed", !!cur.fav);
  };
  $("two").onclick = () => {
    two = !two;
    ls.set("two", two);
    sheet();
  };
  $("tabs").onclick = () => {
    noTab = !noTab;
    ls.set("notab", noTab);
    sheet();
  };
  let pend = null,
    pt = 0;
  const flush = () => {
    clearTimeout(pt);
    if (pend) {
      const p = pend;
      pend = null;
      patch(p.s, p.o);
    }
  };
  const later = (o) => {
    if (pend && pend.s !== cur) flush();
    Object.assign(cur, o);
    pend = { s: cur, o: { ...pend?.o, ...o } };
    clearTimeout(pt);
    pt = setTimeout(flush, 900);
  };
  $("song").onclick = (e) => {
    const b = e.target.closest("[data-a]");
    if (!b) return;
    const d = +b.dataset.d,
      a = b.dataset.a;
    if (a === "tom") {
      let t = (cur.tr || 0) + d;
      if (t > 11 || t < -11) t = 0;
      later({ tr: t });
    }
    if (a === "capo") later({ capoAt: Math.min(11, Math.max(0, capoNow() + d)) });
    if (a === "speed") later({ speed: Math.min(12, Math.max(1, (cur.speed || 2) + d)) });
    if (a === "size") {
      size = Math.min(30, Math.max(11, size + d));
      ls.set("size", size);
    }
    if (a !== "speed") showPop(null);
    sheet();
  };
  let popT = 0;
  const hideIn = (ms) => {
    clearTimeout(popT);
    popT = setTimeout(() => showPop(null), ms);
  };
  function showPop(c, at) {
    clearTimeout(popT);
    popT = 0;
    pop = c;
    popI = c ? posOf(c) : 0;
    drawPop();
    if (c && at) {
      const P = $("pop"),
        r = at.getBoundingClientRect(),
        w = P.offsetWidth,
        H = P.offsetHeight,
        floor = $("bar").getBoundingClientRect().top;
      P.style.left =
        Math.max(
          8,
          Math.min(document.documentElement.clientWidth - w - 8, r.left + r.width / 2 - w / 2),
        ) + "px";
      P.style.top =
        (r.top - H - 6 >= 8
          ? r.top - H - 6
          : r.bottom + 6 + H <= floor
            ? r.bottom + 6
            : Math.max(8, floor - H - 6)) + "px";
    }
    popAt = at || null;
  }
  let popAt = null;
  function drawPop() {
    $("pop").hidden = !pop;
    if (pop) {
      $("popd").innerHTML = diag(pop, popI);
      const n = voicings(pop).length;
      $("popn").hidden = n < 2;
      $("popn").textContent = `Outra posição (${popI + 1} de ${n})`;
    }
  }
  $("popn").onclick = () => {
    const V = voicings(pop);
    popI = (popI + 1) % V.length;
    drawPop();
    patch(cur, { pos: { ...cur.pos, [pop]: V[popI].join() } });
    const b = [...$("shapes").children].find((x) => x.dataset.c === pop);
    if (b) b.innerHTML = diag(pop, popI);
    if (!$("pop").matches(":hover")) hideIn(4000);
  };
  // Mouse: abre ao passar e fecha ao sair. Toque: abre no toque e fecha sozinho.
  for (const i of ["sheet", "shapes"]) {
    const el = $(i),
      hit = (e) => e.target.closest("[data-c]");
    el.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || !(e.movementX || e.movementY)) return;
      const b = hit(e);
      if (b) {
        if (popAt !== b) showPop(b.dataset.c, b);
        clearTimeout(popT);
        popT = 0;
      } else if (pop && !popT) hideIn(250);
    });
    el.addEventListener("pointerleave", () => {
      if (pop && !popT) hideIn(250);
    });
    el.addEventListener("click", (e) => {
      const b = hit(e);
      if (!b) return;
      if (popAt !== b) showPop(b.dataset.c, b);
      if (!b.matches(":hover") || e.pointerType !== "mouse") hideIn(4000);
    });
    el.addEventListener("focusin", (e) => {
      const b = hit(e);
      if (b && b.matches(":focus-visible")) showPop(b.dataset.c, b);
    });
    el.addEventListener("focusout", () => {
      if (pop && !popT) hideIn(1500);
    });
  }
  $("pop").addEventListener("pointerenter", (e) => {
    if (e.pointerType === "mouse") {
      clearTimeout(popT);
      popT = 0;
    }
  });
  $("pop").addEventListener("pointerleave", (e) => {
    if (e.pointerType === "mouse") hideIn(250);
  });
  addEventListener("pointerdown", (e) => {
    if (pop && !e.target.closest("#pop,[data-c]")) showPop(null);
  });
  addEventListener(
    "scroll",
    () => {
      if (pop && !popT && !$("pop").matches(":hover")) hideIn(1200);
    },
    { passive: true },
  );
  let raf = 0,
    lock = null;
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    $("play").textContent = "Rolar";
    lock?.release?.().catch(() => {});
    lock = null;
  }
  function play() {
    if (raf) return stop();
    $("play").textContent = "Parar";
    try {
      navigator.wakeLock
        ?.request("screen")
        .then((l) => {
          if (raf) lock = l;
          else l.release();
        })
        .catch(() => {});
    } catch {}
    let y = scrollY,
      last = performance.now();
    const step = (t) => {
      if (Math.abs(scrollY - y) > 3) y = scrollY;
      y += ((t - last) / 1000) * (3 + (cur.speed || 2) * 4.5);
      last = t;
      scrollTo(0, y);
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 1) return stop();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  $("play").onclick = play;
  addEventListener("keydown", (e) => {
    if ($("song").hidden) return;
    if (e.key === " " && !e.target.closest("button,a,input")) {
      e.preventDefault();
      play();
    }
    if (e.key === "Escape") showPop(null);
  });
  let lastW = 0;
  const sheetRO = new ResizeObserver(() => {
    const w = $("sheet").clientWidth;
    if (w && w !== lastW) {
      lastW = w;
      sheet();
    }
  });
  sheetRO.observe($("sheet"));
  document.fonts?.ready.then(() => {
    if (!$("song").hidden) sheet();
  });

  // ---- editor ----
  const F = ["text", "title", "artist", "key", "capo", "tuning", "tags", "link"];
  $("tunings").innerHTML = TUNINGS.map(([n, t]) => `<option value="${n} (${t})"></option>`).join(
    "",
  );
  // Tira a afinação do meio da cifra e passa para o campo próprio.
  function takeTuning() {
    if ($("e-tuning").value.trim()) return;
    const L = $("e-text").value.split("\n"),
      i = L.findIndex((l) => tuningOf(l));
    if (i < 0) return;
    $("e-tuning").value = tuningOf(L[i]);
    const label = i && /^\s*(afina[çc][ãa]o|tuning)\s*:?\s*$/i.test(L[i - 1]) ? 1 : 0;
    L.splice(i - label, 1 + label);
    $("e-text").value = L.join("\n").replace(/^\s*\n/, "");
  }
  $("e-capo").innerHTML =
    '<option value="0">Sem capotraste</option>' +
    Array.from({ length: 11 }, (_, i) => `<option value="${i + 1}">${i + 1}ª casa</option>`).join(
      "",
    );
  let ePos = {}, // formas escolhidas: acorde -> posição
    eOpen = ""; // acorde com as opções abertas
  const readForm = () => ({
    ...Object.fromEntries(F.map((k) => [k, $("e-" + k).value])),
    pos: ePos,
  });
  function drawForms() {
    const C = chordsOf(parseSong($("e-text").value));
    if (!C.includes(eOpen)) eOpen = "";
    $("e-shapes").hidden = !C.length;
    $("e-chords").innerHTML = C.map(
      (c) =>
        `<button type="button" data-c="${esc(c)}" aria-expanded="${c === eOpen}" aria-label="Escolher a forma de ${esc(c)}"${voicings(c).length < 2 ? " disabled" : ""}>${diag(c, posOf(c, ePos))}</button>`,
    ).join("");
    $("e-forms").hidden = !eOpen;
    $("e-forms").innerHTML = voicings(eOpen)
      .map(
        (_, i) =>
          `<button type="button" data-i="${i}" aria-pressed="${i === posOf(eOpen, ePos)}" aria-label="${esc(eOpen)}, forma ${i + 1}">${diag(eOpen, i)}</button>`,
      )
      .join("");
  }
  $("e-shapes").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const box = b.parentElement,
      at = [...box.children].indexOf(b);
    if (b.dataset.c) eOpen = eOpen === b.dataset.c ? "" : b.dataset.c;
    else {
      ePos = { ...ePos, [eOpen]: voicings(eOpen)[b.dataset.i].join() };
      draft = { id: editId || "", v: readForm() };
    }
    drawForms();
    box.children[at]?.focus({ preventScroll: true });
  };
  function openEdit(id) {
    const s = id && find(id),
      d =
        draft && draft.id === (id || "")
          ? draft.v
          : s
            ? { ...s, tags: (s.tags || []).join(", ") }
            : {};
    editId = id;
    F.forEach((k) => ($("e-" + k).value = d[k] ?? (k === "capo" ? 0 : "")));
    ePos = { ...d.pos };
    eOpen = "";
    drawForms();
    $("e-h").textContent = s ? "Editar música" : "Nova música";
    $("e-del").hidden = !s;
    $("e-del").textContent = "Excluir música";
    $("e-msg").textContent = onlyHere
      ? "Aberto sem o programa: o que você salvar fica só neste navegador. Para criar o TXT, abra pelo “Abrir Palheta.bat”."
      : "";
  }
  $("f").oninput = () => {
    draft = { id: editId || "", v: readForm() };
    drawForms();
  };
  $("e-text").addEventListener("paste", () =>
    setTimeout(() => {
      // aproveita "Tom:" e "Capotraste" do texto colado
      const t = $("e-text").value,
        k = /^\s*tom:?\s*([A-G][#b]?m?)(?![\w])/im.exec(t),
        sh = /forma\s+(?:d[eo]s?\s+acordes?\s+no\s+tom\s+)?de\s+([A-G][#b]?m?)(?![\w])/i.exec(t),
        c = /capo(?:traste)?[^\d\n]{0,20}(\d{1,2})/i.exec(t);
      if (!$("e-key").value && (sh || k)) $("e-key").value = (sh || k)[1];
      if ($("e-capo").value === "0" && c && +c[1] < 12) $("e-capo").value = c[1];
      $("e-text").value = t
        .split("\n")
        .filter((l) => !/^\s*(tom:|\(?forma d|capo(traste)?\b)/i.test(l))
        .join("\n")
        .replace(/^\s*\n/, "");
      takeTuning();
      $("f").oninput();
    }),
  );
  $("f").onsubmit = async (e) => {
    e.preventDefault();
    if (saveBusy) return;
    takeTuning();
    $("f").oninput();
    const v = readForm(),
      m = $("e-msg");
    v.title = v.title.trim();
    if (!v.title || !v.text.trim()) {
      m.textContent = v.title ? "Cole a cifra antes de salvar." : "Escreva o nome da música.";
      $(v.title ? "e-text" : "e-title").focus();
      return;
    }
    if (v.key && !parseChord(v.key.trim())) {
      m.textContent = "Não reconheci o tom. Use algo como G, Am ou F#m.";
      $("e-key").focus();
      return;
    }
    if (v.link && !/^https:\/\//.test(v.link.trim())) {
      m.textContent = "O link precisa começar com https://";
      $("e-link").focus();
      return;
    }
    if (!db) {
      m.textContent = "Sem conexão com suas músicas salvas. Copie o texto e recarregue a página.";
      return;
    }
    const old = editId && find(editId),
      id = old ? editId : "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const o = {
      title: v.title,
      artist: v.artist.trim(),
      key: v.key.trim(),
      capo: +v.capo,
      tags: [
        ...new Set(
          v.tags
            .split(",")
            .map((t) => t.trim())
            .filter(Boolean),
        ),
      ],
      tuning: v.tuning.trim(),
      link: v.link.trim(),
      text: v.text,
      pos: v.pos,
    };
    if (old && (old.capo || 0) !== o.capo) o.capoAt = o.capo;
    saveBusy = true;
    $("e-save").textContent = "Salvando…";
    try {
      await write(id, () =>
        old
          ? db.doc("songs/" + id).update(o)
          : db.doc("songs/" + id).set({ ...o, fav: false, plays: 0, last: 0, created: Date.now() }),
      );
      if (old) Object.assign(old, o);
      else if (!find(id)) songs.push({ id, ...o });
      draft = null;
      location.hash = "m-" + id;
    } catch {
      m.textContent = "Não consegui salvar. Seu texto continua aqui, tente de novo.";
    }
    saveBusy = false;
    $("e-save").textContent = "Salvar";
  };
  $("e-cancel").onclick = () => {
    draft = null;
    location.hash = editId ? "m-" + editId : "";
  };
  $("e-del").onclick = async () => {
    const b = $("e-del");
    if (b.textContent !== "Confirmar exclusão") {
      b.textContent = "Confirmar exclusão";
      return;
    }
    const id = editId;
    try {
      await remove(id);
      draft = null;
      location.hash = "";
    } catch {
      $("e-msg").textContent = "Não consegui excluir. Tente de novo.";
    }
  };

  $("new").hidden = published;

  // ---- tema ----
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const isDark = () =>
    (document.documentElement.dataset.theme || (dark.matches ? "dark" : "light")) === "dark";
  function drawTheme() {
    const t = isDark() ? "Usar tema claro" : "Usar tema escuro";
    $("theme").innerHTML = isDark() ? SUN : MOON;
    $("theme").title = t;
    $("theme").setAttribute("aria-label", t);
  }
  $("theme").onclick = () => {
    const t = isDark() ? "light" : "dark";
    document.documentElement.dataset.theme = t;
    ls.set("theme", t);
    drawTheme();
  };
  dark.addEventListener("change", drawTheme);
  drawTheme();

  // ---- navegação ----
  function route() {
    const h = location.hash.slice(1);
    flush();
    stop();
    showPop(null);
    clearTimeout(playT);
    const m = /^m-(.+)$/.exec(h),
      ed = /^editar-(.+)$/.exec(h);
    let v = "home",
      s = null;
    if (m && (s = find(m[1]))) v = "song";
    else if (h === "acordes") v = "chords";
    else if (!published && (h === "nova" || (ed && find(ed[1])))) v = "edit";
    for (const i of ["home", "chords", "song", "edit"]) $(i).hidden = i !== v;
    for (const a of document.querySelectorAll("#app nav a"))
      if (a.dataset.v === v) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    document.title =
      (v === "song" ? s.title + " · " : v === "chords" ? "Acordes · " : "") + "Palheta";
    if (v !== "song") cur = null;
    if (v === "song") {
      openSong(s);
      if (s !== EX)
        playT = setTimeout(() => {
          if (cur) patch(cur, { plays: (cur.plays || 0) + 1, last: Date.now() });
        }, 30000);
    }
    if (v === "edit") openEdit(ed ? ed[1] : null);
    if (v === "home") home();
    if (v === "chords") dic();
    scrollTo(0, 0);
  }
  addEventListener("hashchange", route);
  addEventListener("pagehide", flush);
  function got(snap) {
    const first = state !== "ok";
    state = "ok";
    songs = snap.docs.map((d) => {
      const o = { ...d.data(), id: d.id };
      if (pend && pend.s.id === d.id) {
        Object.assign(o, pend.o);
        pend.s = o;
      }
      return o;
    });
    if (first) return $("edit").hidden ? route() : undefined;
    if (!$("home").hidden) home();
    else if (cur && cur !== EX) {
      const n = find(cur.id);
      if (!n) {
        location.hash = "";
        return;
      }
      const same =
        n.text === cur.text &&
        n.title === cur.title &&
        n.artist === cur.artist &&
        n.key === cur.key &&
        n.capo === cur.capo &&
        n.tr === cur.tr &&
        n.capoAt === cur.capoAt &&
        n.tuning === cur.tuning &&
        n.link === cur.link;
      if (same) cur = n;
      else openSong(n);
    }
  }
  // Aberto pelo "Abrir Palheta.bat": cada música é um TXT na pasta musicas/ (ver servidor.js).
  async function filesDb() {
    const API = "/api/musicas";
    const call = async (method, id, body) => {
      const r = await fetch(API + (id ? "/" + id : ""), {
        method,
        body: body && JSON.stringify(body),
      });
      if (!r.ok) throw new Error("Erro " + r.status);
      return r.json();
    };
    try {
      if (!location.protocol.startsWith("http") || !Array.isArray(await call("GET"))) return null;
    } catch {
      return null;
    }
    let notify = () => {};
    const change = async (...a) => {
      await call(...a);
      notify();
    };
    return {
      doc(path) {
        const id = path.split("/")[1];
        return {
          set: (o) => change("PUT", id, o),
          update: (o) => change("PATCH", id, o),
          delete: () => change("DELETE", id),
        };
      },
      collection() {
        return {
          onSnapshot(ok, fail) {
            let n = 0;
            notify = async () => {
              const me = ++n;
              try {
                const L = await call("GET");
                if (me === n) ok({ docs: L.map(({ id, ...o }) => ({ id, data: () => o })) });
              } catch (e) {
                fail(e);
              }
            };
            // Ao voltar para a página, mostra os TXT criados ou alterados na pasta.
            addEventListener("focus", () => notify());
            notify();
          },
        };
      },
    };
  }
  // Aberto pelo Live Server com o programa ligado: passa para a pasta o que ficou salvo só no
  // navegador e segue para o endereço do programa.
  async function goToProgram() {
    const HOME = "http://127.0.0.1:5510";
    if (published || location.protocol !== "http:" || location.port === "5510") return false;
    try {
      const api = async (method, id, body) => {
        const r = await fetch(HOME + "/api/musicas" + (id ? "/" + id : ""), {
          method,
          body: body && JSON.stringify(body),
          signal: AbortSignal.timeout(4000),
        });
        if (!r.ok) throw new Error("Erro " + r.status);
        return r.json();
      };
      const have = new Set((await api("GET")).map((s) => s.id)),
        raw = localStorage.getItem("cad-songs");
      for (const [id, o] of Object.entries(JSON.parse(raw) || {})) {
        if (!o || !Object.keys(o).length) continue;
        if (!have.has(id)) {
          if (o.title && o.text) await api("PUT", id, o);
        } else if (!o.created) await api("PATCH", id, o); // com "created", já foi passada antes
      }
      if (raw) localStorage.setItem("cad-songs-copia", raw);
      localStorage.removeItem("cad-songs");
      location.replace(HOME + "/" + location.hash);
      return true;
    } catch {
      return false;
    }
  }
  // Fora do Claude e sem o programa, as músicas vêm de js/musicas.js.
  // Músicas novas e mudanças feitas pelo app ficam só neste navegador, por cima do arquivo.
  const isLocal = !window.claude;
  function localDb() {
    const KEY = "cad-songs";
    let notify = () => {};
    const clean = (v) =>
      typeof v === "string" ? v.replace(/[\u200b\u2060\ufeff]|[ \t]+$/gm, "").trim() : v;
    const same = (a, b) => JSON.stringify(clean(a)) === JSON.stringify(clean(b));
    const files = {};
    for (const { id, ...o } of typeof MUSICAS === "undefined" ? [] : MUSICAS)
      files[id] = { ...o, text: o.text.replace(/^\n|\n$/g, "") };
    // Guarda só o que difere do arquivo, para que atualizações dele apareçam. null = excluída.
    const read = () => {
      const all = JSON.parse(localStorage.getItem(KEY)) || {};
      for (const id in files)
        for (const k in all[id] || {}) if (same(all[id][k], files[id][k])) delete all[id][k];
      return all;
    };
    const change = async (fn) => {
      const all = read();
      fn(all);
      localStorage.setItem(KEY, JSON.stringify(all));
      setTimeout(notify);
    };
    return {
      doc(path) {
        const id = path.split("/")[1];
        return {
          set: (o) => change((all) => (all[id] = o)),
          update: (o) =>
            change((all) => {
              if (all[id] === null || !(all[id] || files[id]))
                throw new Error("Música não encontrada");
              all[id] = { ...all[id], ...o };
            }),
          delete: () =>
            change((all) => {
              if (files[id]) all[id] = null;
              else delete all[id];
            }),
        };
      },
      collection() {
        return {
          onSnapshot(ok, fail) {
            notify = () => {
              let all;
              try {
                all = read();
              } catch (e) {
                return fail(e);
              }
              const ids = Object.keys({ ...files, ...all }).filter((id) => all[id] !== null);
              ok({ docs: ids.map((id) => ({ id, data: () => ({ ...files[id], ...all[id] }) })) });
            };
            addEventListener("storage", (e) => {
              if (e.key === KEY || e.key === null) notify();
            });
            change(() => {}).catch(() => {});
            notify();
          },
        };
      },
    };
  }
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => ({ draft }));
  const start = (d) => {
    if (d?.draft) draft = d.draft;
    route();
  };
  if (hot?.ready) hot.ready(start);
  else start(hot?.data);
  (async () => {
    const fail = () => {
      if (state === "load") {
        state = "err";
        if (!$("home").hidden) home();
      }
    };
    const t = setTimeout(fail, 15000);
    try {
      if (isLocal && (await goToProgram())) return clearTimeout(t);
      if (isLocal) db = (!published && (await filesDb())) || ((onlyHere = true), localDb());
      else db = await window.claude?.use("db");
    } catch {}
    if (!db) {
      clearTimeout(t);
      return fail();
    }
    db.collection("songs").onSnapshot(
      (s) => {
        clearTimeout(t);
        got(s);
      },
      () => {
        clearTimeout(t);
        fail();
      },
    );
  })();
}
