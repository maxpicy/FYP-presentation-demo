// Demo web app.
// Pages 1 to 7 each hold their own large animated board (1280 x 720): TRAINING = the two routes to a description (an
// overview), route 1 (lines written by AI), route 2 (real recordings), how one clip becomes a training row, how the model
// learns; INFERENCE = thinking, speaking. Every part of a board is drawn faintly from the start and filled in step by step;
// every animation is a tween on that page's own timeline, so the board is a pure function of the time T and any step can be
// shown with everything before it. Page 8 plays clips side by side.
// All content comes from data.js (make_demo_data.py); nothing is generated here.
(() => {
"use strict";
const D = window.DEMO, NS = "http://www.w3.org/2000/svg";
const $ = (s, root = document) => root.querySelector(s);
const elH = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, p) => a + (b - a) * p;
const eio = (p) => p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
const lin = (p) => p;
const back = (p) => { const c1 = 1.70158, c3 = c1 + 1; return p <= 0 ? 0 : 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const bare = (w) => w.replace(/^[^\w']+|[^\w']+$/g, "");
const short = (s, n) => s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s;
const num = (n) => n.toLocaleString("en");
const kilo = (n) => num(Math.round(n / 1000) * 1000);
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const TOK = D.tokensReal ? "token" : "piece";
function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ------------------------------------------------------------------ the timeline engine
const svg = $("#flow");
let tweens = [], cues = [], PH = [], END = 0, AMB = 0, L = svg, defs = null, tcur = 0, UID = 0;
const G = 0.2;                                    // how faint a part is before its step
const I = { v: 0 };                               // which inference run is shown (the emotion written in)
function E(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const k in (attrs || {})) e.setAttribute(k, attrs[k]); (parent || L).appendChild(e); return e; }
function txt(x, y, s, cls, parent, anchor) { const t = E("text", { x, y, class: cls, "text-anchor": anchor || "middle" }, parent); t.textContent = s; return t; }
const rect = (x, y, w, h, cls, rx, parent) => E("rect", { x, y, width: w, height: h, rx: rx == null ? 10 : rx, class: cls }, parent);
function FO(x, y, w, h, cls, parent) { const fo = E("foreignObject", { x, y, width: w, height: h }, parent), d = document.createElement("div"); d.className = cls; fo.appendChild(d); return d; }
function html(x, y, w, h, content, style, parent) { const d = FO(x, y, w, h, "fo", parent); if (style) d.style.cssText = style; d.innerHTML = content; return d; }
function tw(t0, d, fn, o) { o = o || {}; tweens.push({ t0, d: Math.max(d, 1e-3), fn, mod: !!o.mod, ease: o.ease || eio }); }
function render(T) { for (const w of tweens) { if (w.mod && T < w.t0) continue; const raw = clamp((T - w.t0) / w.d); w.fn(w.ease(raw), T, raw); } }
const op = (e, v) => { e.style.opacity = v; };
const ghost = (e) => { op(e, G); return e; };
const ghostIn = (e, t0, d) => tw(t0, d || .5, (p) => op(e, G + (1 - G) * p));
const fadeIn = (e, t0, d) => tw(t0, d || .4, (p) => op(e, p));
const fadeOut = (e, t0, d, to) => tw(t0, d || .4, (p) => op(e, lerp(1, to || 0, p)), { mod: true });
function pop(e, cx, cy, t0, d, from) { const g0 = from == null ? G : from; tw(t0, d || .45, (p, T, raw) => { const s = raw <= 0 ? 1 : lerp(.6, 1, p); e.setAttribute("transform", `translate(${cx} ${cy}) scale(${s}) translate(${-cx} ${-cy})`); op(e, g0 + (1 - g0) * clamp(raw * 2)); }, { ease: back }); }
const MK = { "w-reason": "ahg", "w-you": "ahy", "w-sound": "aho", "w-ink": "ahk", "w-text": "aht", "dashwire": "ahk" };
function arrow(d, t0, dur, cls) {
  const mk = "url(#" + ((cls || "").split(" ").map((c) => MK[c]).find(Boolean) || "ah") + ")";
  const g = E("path", { d, class: (cls || "wire") + " ghostline", "marker-end": "url(#ah)" });
  const p = E("path", { d, class: cls || "wire", pathLength: 1, "stroke-dasharray": "1 1" });
  tw(t0, dur || .5, (q) => { p.style.strokeDashoffset = 1 - q; op(p, q > 0 ? 1 : 0); if (q > .97) p.setAttribute("marker-end", mk); else p.removeAttribute("marker-end"); });
  return g;
}
const freePath = (d) => E("path", { d, fill: "none", stroke: "none" });
function packet(path, shape, t0, d) {
  const len = path.getTotalLength();
  tw(t0, d || .9, (p, T, raw) => { if (raw <= 0 || raw >= 1) { op(shape, 0); return; } const q = path.getPointAtLength(p * len); op(shape, 1); shape.setAttribute("transform", `translate(${q.x} ${q.y})`); });
}
function glow(x, y, w, h, start, stop, color) {
  const g = E("rect", { x, y, width: w, height: h, rx: 12, class: "glow" }); if (color) g.style.stroke = color;
  tw(0, 1e6, (p, T) => { if (T < start || T > stop) { op(g, 0); return; } const ph = (AMB % 1.3) / 1.3, k = ph * 10; g.setAttribute("x", x - k); g.setAttribute("y", y - k); g.setAttribute("width", w + 2 * k); g.setAttribute("height", h + 2 * k); op(g, .55 * (1 - ph)); }, { ease: lin });
}
function sweep(x, y, w, h, color, t0, dur) {
  const id = "sw" + (++UID), c = E("clipPath", { id }, defs); E("rect", { x, y, width: w, height: h, rx: 10 }, c);
  const r = E("rect", { x, y, width: 30, height: h, fill: color, "clip-path": `url(#${id})` });
  tw(t0, dur || 1, (p, T, raw) => { r.setAttribute("x", x - 30 + p * (w + 30)); op(r, raw > 0 && raw < 1 ? .3 : 0); }, { ease: lin });
}
const KIND = { text: ["--text", "--textFill"], reason: ["--reason", "--reasonFill"], you: ["--you", "--youFill"], sound: ["--sound", "--soundFill"], grey: ["--wire", "--panel"], ink: ["--ink", "--ink"] };
function pill(s, kind, parent) {      // a small labelled packet, centred on its own origin
  const g = E("g", {}, parent), w = Math.max(28, s.length * 7.6 + 20), [c, f] = KIND[kind];
  E("rect", { x: -w / 2, y: -12, width: w, height: 24, rx: 12, fill: `var(${f})`, stroke: `var(${c})`, "stroke-width": 1.7 }, g);
  const t = txt(0, 5, s, "t-pill", g); t.style.fill = kind === "ink" ? "#fff" : kind === "you" ? "var(--you)" : "var(--ink)";
  op(g, 0); return g;
}
function waveChip(parent, color) { const g = E("g", {}, parent); [6, 13, 19, 10, 15, 7].forEach((h, i) => E("rect", { x: -13 + i * 4.6, y: -h / 2, width: 3, height: h, rx: 1.4, fill: color || "var(--sound)" }, g)); op(g, 0); return g; }
function toSvg(node, fx, fy) {       // where an HTML node inside the board sits, in the board's own units
  const r = node.getBoundingClientRect(), m = svg.getScreenCTM(); if (!m || !r.width) return null;
  const p = new DOMPoint(r.left + r.width * (fx == null ? .5 : fx), r.top + r.height * (fy == null ? .5 : fy)).matrixTransform(m.inverse()); return [p.x, p.y];
}
const step = (title, desc, fn) => { const s = { t0: tcur, title, desc }; PH.push(s); tcur = fn(tcur); s.t1 = tcur; };
const badge = (n, x, y, parent, color) => { const g = E("g", {}, parent); E("circle", { cx: x, cy: y, r: 13, fill: color || "var(--ink)" }, g); txt(x, y + 5, String(n), "t-badge", g); return g; };
const cap = (x, y, s, color, parent, anchor) => { const t = txt(x, y, s, "t-cap", parent, anchor || "start"); t.style.fill = color || "var(--muted)"; return t; };
const tick = "<span style='color:#15805A;font-weight:700'>✓</span> ";

// ------------------------------------------------------------------ pieces shared by the pages
function byTime(spans, times) { let last = -1; tw(0, 1e6, (p, T) => { let n = 0; for (let i = 0; i < times.length; i++) if (T >= times[i]) n++; if (n === last) return; last = n; spans.forEach((s, i) => { s.style.opacity = T >= times[i] ? 1 : 0; }); }, { ease: lin }); }
function tokenChips(x, y, w, h, tokens, times, px) { const d = FO(x, y, w, h, "fo toks"); d.style.fontSize = px + "px"; d.style.lineHeight = 1.5; const sp = tokens.map((t) => { const s = elH("span", null, t.trim()); d.append(s); return s; }); byTime(sp, times); return sp; }
function descText(x, y, w, h, tokens, seedN, times, px) { const d = FO(x, y, w, h, "fo dtxt"); d.style.fontSize = px + "px"; const sp = tokens.map((t, i) => { const s = elH("span", i < seedN ? "you" : null, t); d.append(s); return s; }); byTime(sp, times); return sp; }
function segBox(x, y, w, h, kind, label, color) {
  const bg = rect(x, y, w, h, kind, 9), c = cap(x + 10, y + 18, label, color); op(bg, G); op(c, .5);
  return { on: (t0) => { tw(t0, .35, (p) => { op(bg, G + (1 - G) * p); op(c, .5 + .5 * p); }); }, solid: () => { op(bg, 1); op(c, 1); } };
}
// three label chips, one under the other; each pops in at its own time (the times may be filled in later)
function labelChips(x, y, w, labels, you, times, hh) {
  hh = hh || 26;
  return [["emotion", labels.emotion], ["pace", labels.pace], ["pitch", labels.pitch]].map(([k, v], i) => {
    const g = E("g"), yy = y + i * (hh + 7), mine = i === 0 && you, cx = x + w / 2, cy = yy + hh / 2;
    E("rect", { x, y: yy, width: w, height: hh, rx: hh / 2, fill: `var(${mine ? "--youFill" : "--panel"})`, stroke: `var(${mine ? "--you" : "--reason"})`, "stroke-width": 1.6 }, g);
    cap(x + 11, cy + 4, k.toUpperCase(), mine ? "var(--you)" : "var(--reasonDark)", g).style.fontSize = "9.5px";
    const b = txt(x + w - 12, cy + 5, v, "t-word", g, "end"); if (mine) b.style.fill = "var(--you)";
    tw(0, 1e6, (p, T) => { const raw = clamp((T - times[i]) / .4), s = raw <= 0 ? 1 : lerp(.6, 1, back(raw)); g.setAttribute("transform", `translate(${cx} ${cy}) scale(${s}) translate(${-cx} ${-cy})`); op(g, clamp(raw * 2.5)); }, { ease: lin });
    return { g, at: [cx, cy] };
  });
}
// the plan: one column per word, three rows (pitch, length, loudness)
function planGrid(x, y, w, h, plan, words, o) {
  o = o || {}; const LW = o.lw == null ? 70 : o.lw, n = plan.length, x0 = x + LW, cw = (w - LW - 2) / n, wr = o.wordRow === false ? 0 : 24, rh = (h - wr - 8) / 3, MAX = [15, 15, 7];
  const P = { cols: [], x: (i) => x0 + (i + .5) * cw, top: y, cw, rh, rowLab: [], rows: [0, 1, 2].map((r) => y + wr + r * (rh + 4)) };
  ["pitch", "length", "loudness"].forEach((nm, r) => { P.rowLab[r] = txt(x + 8, P.rows[r] + rh / 2 + 5, o.rowNames ? o.rowNames[r] : nm, "t-sm", null, "start"); op(P.rowLab[r], G); });
  const wfs = clamp(Math.floor((cw - 4) / (Math.max(...words.map((x) => bare(x).length)) * .58)), 8, 15);      // one size for the whole row of words
  plan.forEach((p, i) => {
    const cx = P.x(i), C = { word: wr ? txt(cx, y + 17, bare(words[i]), "t-word") : null, bg: [], bar: [], num: [] };
    if (C.word) { C.word.style.fontSize = wfs + "px"; op(C.word, 0); }
    for (let r = 0; r < 3; r++) {
      C.bg[r] = rect(x0 + i * cw + 1.5, P.rows[r], cw - 3, rh, "cellbg", 4); op(C.bg[r], G * 2);
      const fr = p[r] == null ? 0 : (p[r] + 1) / (MAX[r] + 1);
      C.bar[r] = rect(x0 + i * cw + 1.5, P.rows[r] + rh, cw - 3, 0, "bar" + r, 4); C.bar[r].dataset.h = rh * fr; C.bar[r].dataset.y = P.rows[r];
      C.num[r] = txt(cx, P.rows[r] + rh / 2 + 5, p[r] == null ? "–" : String(p[r]), "t-num"); if (cw < 26) C.num[r].style.fontSize = "11px"; op(C.num[r], 0);
    }
    P.cols.push(C);
  });
  P.grow = (i, t0) => { const C = P.cols[i]; if (C.word) fadeIn(C.word, t0, .2); for (let r = 0; r < 3; r++) { const b = C.bar[r], hh = +b.dataset.h, yb = +b.dataset.y + rh; tw(t0 + r * .05, .35, (p) => { b.setAttribute("height", hh * p); b.setAttribute("y", yb - hh * p); }); fadeIn(C.num[r], t0 + r * .05 + .1, .25); tw(t0, .2, (p) => op(C.bg[r], G * 2 + (1 - G * 2) * p), { mod: true }); } };
  P.full = () => { P.cols.forEach((C) => { if (C.word) op(C.word, 1); for (let r = 0; r < 3; r++) { const b = C.bar[r], hh = +b.dataset.h; b.setAttribute("height", hh); b.setAttribute("y", +b.dataset.y + rh - hh); op(C.num[r], 1); op(C.bg[r], 1); } }); P.rowLab.forEach((l) => op(l, 1)); };
  P.ring = rect(0, y - 2, cw + 2, h + 2, "hl", 6); op(P.ring, 0);
  return P;
}
// the sound frames: one column per frame, 10 codes; the shade follows the code's value
function frameGrid(x, y, w, h, codes, N) {
  const cw = w / N, ch = h / 10, cols = [];
  E("rect", { x, y, width: w, height: h, rx: 3, fill: "#fff", "fill-opacity": .6 });
  for (let t = 0; t < N; t++) {
    const g = E("g"); g.style.display = "none";
    for (let k = 0; k < 10; k++) { const code = codes ? codes[t][k] : null; E("rect", { x: x + t * cw, y: y + k * ch, width: Math.max(cw - (cw > 4 ? .9 : 0), 1), height: ch - .9, class: k ? "c1" : "c0", "fill-opacity": code == null ? (k ? .5 : .8) : (.3 + .7 * (((code * 2654435761) >>> 0) % 1000) / 1000).toFixed(2) }, g); }
    cols.push(g);
  }
  const F = { x: (t) => x + (t + .5) * cw, y, h, cw, n: -1 };
  F.show = (n) => { if (n === F.n) return; F.n = n; cols.forEach((g, i) => { g.style.display = i < n ? "" : "none"; }); };
  F.byTime = (times, onN) => tw(0, 1e6, (p, T) => { let n = 0; while (n < N && T >= times[n]) n++; const was = F.n; F.show(n); if (onN && was !== n) onN(n); }, { ease: lin });
  return F;
}
// a waveform as bars: grey once revealed, orange where already played
function waveform(x, yc, w, h, peaks, NB, parent) {
  const mk = (cls) => { const g = E("g", {}, parent); for (let i = 0; i < NB; i++) { const pk = peaks[Math.min(peaks.length - 1, Math.floor(i / NB * peaks.length))], hh = Math.max(2, pk / 100 * h); E("rect", { x: x + i * (w / NB) + .4, y: yc - hh / 2, width: Math.max(1.4, w / NB - 1.2), height: hh, rx: 1, class: cls }, g); } return g; };
  const clip = (g) => { const c = E("clipPath", { id: "wv" + (++UID) }, defs), r = E("rect", { x, y: yc - h, width: 0, height: 2 * h }, c); g.setAttribute("clip-path", `url(#${c.id})`); return r; };
  const r1 = clip(mk("abar")), r2 = clip(mk("abar-on"));
  return { reveal: (p) => r1.setAttribute("width", p * (w + 2)), played: (p) => r2.setAttribute("width", p * (w + 2)) };
}
const playGlyph = (cx, cy, r, parent) => { E("circle", { cx, cy, r, fill: "var(--ink)" }, parent); E("path", { d: `M${cx - r * .28} ${cy - r * .45} L${cx + r * .5} ${cy} L${cx - r * .28} ${cy + r * .45} Z`, fill: "#fff" }, parent); };
const nodeBox = (x, y, w, h, cls, title, subs, parent) => { const g = E("g", {}, parent); rect(x, y, w, h, cls, 12, g); const n = subs.length, y0 = y + h / 2 - n * 9 + 4; txt(x + w / 2, y0, title, "t-node", g); subs.forEach((s, i) => txt(x + w / 2, y0 + 22 + i * 18, s, "t-sub", g)); return g; };

// ================================================================== PAGE 1: two routes to a description
// The overview of where a clip's description comes from (user, 2026-12-03: "show a diagram visualizing the 2 routes followed
// by the routes themselves"): route 1 (lines written by AI: the description first, the audio made from it) above route 2
// (real recordings: the audio first, a published description looked up for it); the same two things in opposite order;
// what each route gives. Pages 2 and 3 show each route step by step. Counts: the training set (D.describe.captions).
function docIcon(cx, cy, k, parent) {           // a page of writing (the description), k = scale
  const g = E("g", { transform: `translate(${cx} ${cy}) scale(${k})` }, parent);
  E("path", { d: "M-22,-28 H10 L22,-16 V28 H-22 Z", fill: "#fff", stroke: "var(--reason)", "stroke-width": 2.2, "stroke-linejoin": "round" }, g);
  E("path", { d: "M10,-28 V-16 H22", fill: "none", stroke: "var(--reason)", "stroke-width": 2.2, "stroke-linejoin": "round" }, g);
  [[-8, 24], [1, 28], [10, 28], [19, 16]].forEach(([y, w]) => E("rect", { x: -14, y: y - 2, width: w, height: 4, rx: 2, fill: "var(--reason)" }, g));
  return g;
}
function waveIcon(cx, cy, k, parent) {          // a waveform (the audio), k = scale
  const g = E("g", { transform: `translate(${cx} ${cy}) scale(${k})` }, parent);
  [14, 30, 46, 24, 40, 18, 34, 12].forEach((h, i) => E("rect", { x: -34 + i * 9, y: -h / 2, width: 5, height: h, rx: 2.5, fill: "var(--sound)" }, g));
  return g;
}
function pageRoutes() {
  const C = D.describe.captions, about = (n) => "about " + num(Math.round(n / 1e4) * 1e4) + " clips";
  const OX = 30, OW = 190, AX = 280, MX = 560, MW = 180, BX = 800, TW = 220, TH = 150, RX = 1062, RW = 192, RY = 150, RH = 278;
  const LANE = [{ y: 52, name: "ROUTE 1 · LINES WRITTEN BY AI", col: "var(--reasonDark)", count: about(C.ai) },
                { y: 300, name: "ROUTE 2 · REAL RECORDINGS", col: "var(--tfm)", count: about(C.web + C.audiobooks + C.acted) }];
  LANE.forEach((ln) => { ln.ty = ln.y + 52; ln.cy = ln.ty + TH / 2; });
  const [L1, L2] = LANE;
  // the two lanes, the column heads, the counts
  const bands = LANE.map((ln) => { const g = E("g"); rect(20, ln.y, 1014, 226, "cardsoft", 16, g); E("rect", { x: 20, y: ln.y + 14, width: 5, height: 198, rx: 2.5, fill: ln.col }, g); txt(42, ln.y + 30, ln.name, "t-stage", g, "start").style.fill = ln.col; op(g, G); return g; });
  const heads = E("g"); [["FIRST", AX + TW / 2], ["THEN", BX + TW / 2]].forEach(([s, x]) => { txt(x, 34, s, "t-stage", heads).style.fill = "var(--ink)"; });
  E("path", { d: `M${AX + TW / 2 + 44},29 H${BX + TW / 2 - 40}`, class: "wire", "marker-end": "url(#ah)" }, heads); op(heads, G);
  const cnt = LANE.map((ln) => { const t = txt(1018, ln.y + 30, ln.count, "t-labm", null, "end"); op(t, 0); return t; });
  // the description and the audio of each route: the same two things, in opposite order
  const tileOf = (x, y, desc, title, sub) => {
    const g = E("g");
    E("rect", { x, y, width: TW, height: TH, rx: 16, fill: desc ? "var(--reasonFill)" : "var(--soundFill)", stroke: desc ? "var(--reason)" : "var(--sound)", "stroke-width": 2.2 }, g);
    (desc ? docIcon : waveIcon)(x + TW / 2, y + 52, 1, g);
    txt(x + TW / 2, y + 109, title, "t-node", g).style.fill = desc ? "var(--reasonDark)" : "var(--sound)";
    txt(x + TW / 2, y + 131, sub, "t-sub", g).style.fontSize = "14.5px";
    op(g, G); return { g, x, y, cx: x + TW / 2, cy: y + TH / 2 };
  };
  const a1 = tileOf(AX, L1.ty, true, "The description", "how to say the line"), b1 = tileOf(BX, L1.ty, false, "The audio", "made from the description");
  const a2 = tileOf(AX, L2.ty, false, "The audio", "a real recording"), b2 = tileOf(BX, L2.ty, true, "The description", "looked up for it");
  // where each route starts, and what turns its first thing into its second
  const o1 = nodeBox(OX, L1.cy - 55, OW, 110, "tool", "A teacher AI", ["writes a line,", "and how to say it"]); op(o1, G);
  const m1 = nodeBox(MX, L1.cy - 55, MW, 110, "tool", "A speech model", ["speaks the line,", "as described"]); op(m1, G);
  const o2 = nodeBox(OX, L2.cy - 55, OW, 110, "card", "People speaking", ["audiobooks, actors,", "talk shows, podcasts"]); op(o2, G);
  const m2 = nodeBox(MX, L2.cy - 55, MW, 110, "tool", "A look-up", ["in published", "descriptions:", "an exact match only"]); op(m2, G);
  const nm = E("g"); rect(MX + MW / 2 - 165, 540, 330, 36, "cardsoft", 18, nm); txt(MX + MW / 2, 563, "No exact match: no description", "t-word", nm); op(nm, G);
  // what both routes give
  const res = E("g"); rect(RX, RY, RW, RH, "card", 16, res).setAttribute("style", "stroke:var(--ink);stroke-width:2.4");
  cap(RX + 18, RY + 28, "BOTH ROUTES GIVE", "var(--ink)", res);
  E("rect", { x: RX + 16, y: RY + 44, width: 70, height: 58, rx: 10, fill: "var(--soundFill)", stroke: "var(--sound)", "stroke-width": 1.8 }, res); waveIcon(RX + 51, RY + 73, .62, res);
  txt(RX + 96, RY + 81, "+", "t-h2", res);
  E("rect", { x: RX + 106, y: RY + 44, width: 70, height: 58, rx: 10, fill: "var(--reasonFill)", stroke: "var(--reason)", "stroke-width": 1.8 }, res); docIcon(RX + 141, RY + 73, .7, res);
  html(RX + 12, RY + 114, RW - 24, 52, "a clip and its description", "font-size:18px;font-weight:700;line-height:1.3;text-align:center", res);
  html(RX + 12, RY + 170, RW - 24, 48, "with three labels: emotion, pace and pitch", "font-size:14.5px;line-height:1.35;color:#646B7D;text-align:center", res);
  E("line", { x1: RX + 24, y1: RY + 226, x2: RX + RW - 24, y2: RY + 226, stroke: "var(--line)", "stroke-width": 1.4 }, res);
  txt(RX + RW / 2, RY + 254, "each becomes a training row", "t-sm", res).style.fontSize = "14px";
  op(res, G);
  // what each route gives
  const gives = [[20, L1, "The audio follows its description.", "The voice is synthetic."], [644, L2, "The voice is real.", "The description came afterwards."]].map(([x, ln, good, bad]) => {
    const g = E("g"); rect(x, 594, 610, 110, "card", 14, g); E("rect", { x, y: 594, width: 610, height: 8, rx: 4, fill: ln.col }, g);
    cap(x + 22, 628, ln.name, ln.col, g);
    html(x + 22, 638, 566, 62, "<div><b style='color:#15805A'>✓</b>&nbsp; " + good + "</div><div><b style='color:#B3261E'>✗</b>&nbsp; " + bad + "</div>", "font-size:18px;font-weight:600;line-height:1.5", g);
    op(g, G); return { g, cx: x + 305, cy: 649 };
  });
  // a connector between the two tiles that hold the same thing (no arrowhead: it is not a flow)
  const link = (x1, y1, x2, y2, col, t0, dur) => {
    const p = E("path", { d: `M${x1},${y1} L${x2},${y2}`, fill: "none", stroke: col, "stroke-width": 3, "stroke-linecap": "round", pathLength: 1, "stroke-dasharray": "1 1" });
    const e1 = E("circle", { cx: x1, cy: y1, r: 5, fill: col }), e2 = E("circle", { cx: x2, cy: y2, r: 5, fill: col });
    tw(t0, dur, (q, T, raw) => { p.style.strokeDashoffset = 1 - q; op(p, raw > 0 ? 1 : 0); op(e1, raw > 0 ? 1 : 0); op(e2, raw >= 1 ? 1 : 0); });
  };

  step("Two routes, one result", "To learn to reason about how a line should sound, the model needs clips that come with a description of how they sound. There are two routes to such a clip, and both end in the same place.", (t0) => {
    bands.forEach((b, i) => ghostIn(b, t0 + i * .35, .5)); ghostIn(heads, t0 + .9, .5); pop(res, RX + RW / 2, RY + RH / 2, t0 + 1.3, .5);
    return t0 + 2.6;
  });
  step("Route 1: the description first", "A teacher AI writes a line and how to say it. A speech model then speaks the line as described, so the audio is made from the description. Page 2 shows this route step by step.", (t0) => {
    ghostIn(o1, t0, .4); sweep(OX, L1.cy - 55, OW, 110, "var(--ink)", t0 + .3, .9);
    packet(arrow(`M${OX + OW},${L1.cy} L${AX - 2},${L1.cy}`, t0 + 1.2, .35, "wire w-reason"), pill("how to say it", "reason"), t0 + 1.2, .6);
    pop(a1.g, a1.cx, a1.cy, t0 + 1.7);
    packet(arrow(`M${AX + TW},${L1.cy} L${MX - 2},${L1.cy}`, t0 + 2.5, .35, "wire w-reason"), pill("the description", "reason"), t0 + 2.5, .7);
    ghostIn(m1, t0 + 2.9, .4); sweep(MX, L1.cy - 55, MW, 110, "var(--sound)", t0 + 3.2, .9);
    packet(arrow(`M${MX + MW},${L1.cy} L${BX - 2},${L1.cy}`, t0 + 4.1, .35, "wire w-sound"), waveChip(), t0 + 4.1, .6);
    pop(b1.g, b1.cx, b1.cy, t0 + 4.6);
    packet(arrow(`M${BX + TW},${L1.cy} C${BX + TW + 26},${L1.cy} ${RX - 22},${RY + 112} ${RX - 2},${RY + 112}`, t0 + 5.4, .4, "wire w-ink"), pill("clip + description", "grey"), t0 + 5.4, .7);
    fadeIn(cnt[0], t0 + 5.9, .4);
    return t0 + 6.8;
  });
  step("Route 2: the audio first", "A real recording comes first: an audiobook reader, an actor, or speech from the web. A description that other researchers published is looked up for it, and kept only if it matches exactly. Without a match, the clip has no description. Page 3 shows this route.", (t0) => {
    ghostIn(o2, t0, .4);
    packet(arrow(`M${OX + OW},${L2.cy} L${AX - 2},${L2.cy}`, t0 + .5, .35, "wire w-sound"), waveChip(), t0 + .5, .6);
    pop(a2.g, a2.cx, a2.cy, t0 + 1.0);
    packet(arrow(`M${AX + TW},${L2.cy} L${MX - 2},${L2.cy}`, t0 + 1.8, .35, "wire w-sound"), waveChip(), t0 + 1.8, .6);
    ghostIn(m2, t0 + 2.2, .4); sweep(MX, L2.cy - 55, MW, 110, "var(--reason)", t0 + 2.5, .9);
    packet(arrow(`M${MX + MW},${L2.cy} L${BX - 2},${L2.cy}`, t0 + 3.4, .35, "wire w-reason"), pill("an exact match", "reason"), t0 + 3.4, .7);
    pop(b2.g, b2.cx, b2.cy, t0 + 3.9);
    packet(arrow(`M${MX + MW / 2},${L2.cy + 55} L${MX + MW / 2},538`, t0 + 4.6, .3), pill("no match", "grey"), t0 + 4.6, .5); ghostIn(nm, t0 + 4.9, .4);
    packet(arrow(`M${BX + TW},${L2.cy} C${BX + TW + 26},${L2.cy} ${RX - 22},${RY + RH - 112} ${RX - 2},${RY + RH - 112}`, t0 + 5.6, .4, "wire w-ink"), pill("clip + description", "grey"), t0 + 5.6, .7);
    fadeIn(cnt[1], t0 + 6.1, .4);
    return t0 + 7.0;
  });
  step("The same two things, in opposite order", "Both routes end with a clip and its description. Route 1 writes the description first and makes the audio from it; route 2 starts from the audio and finds the description afterwards.", (t0) => {
    glow(a1.x, a1.y, TW, TH, t0 + .2, t0 + 1.9, "var(--reason)"); glow(b2.x, b2.y, TW, TH, t0 + .2, t0 + 1.9, "var(--reason)");
    link(a1.cx, L1.ty + TH + 6, b2.cx, L2.ty - 6, "var(--reason)", t0 + .3, .8);
    glow(b1.x, b1.y, TW, TH, t0 + 1.9, t0 + 3.6, "var(--sound)"); glow(a2.x, a2.y, TW, TH, t0 + 1.9, t0 + 3.6, "var(--sound)");
    link(b1.cx, L1.ty + TH + 6, a2.cx, L2.ty - 6, "var(--sound)", t0 + 2.0, .8);
    // the label where the two connectors cross, drawn after them so it sits on top
    const xp = E("g"), xs = "same two things, opposite order", xw = xs.length * 7.8 + 32; rect(-xw / 2, -16, xw, 32, "card", 16, xp).setAttribute("style", "stroke:var(--ink);stroke-width:1.6"); txt(0, 5, xs, "t-word", xp).style.fontSize = "14.5px";
    xp.setAttribute("transform", `translate(${(a1.cx + b1.cx) / 2} ${(L1.ty + TH + L2.ty) / 2})`); op(xp, 0);
    tw(t0 + 3.0, .4, (p) => op(xp, p));
    return t0 + 4.2;
  });
  step("What each route gives", "Route 1: the audio follows its description, but the voice is synthetic. Route 2: the voice is real, but the description came afterwards. Either way, each clip becomes one training row (page 4).", (t0) => {
    gives.forEach((v, i) => pop(v.g, v.cx, v.cy, t0 + .2 + i * .7, .45));
    return t0 + 2.6;
  });
}

// ================================================================== PAGE 2: route 1, lines written by AI
// Two boards on one page: A (the seed, the teacher, what it writes), then B (why a full direction; the speech model speaks
// it). The boards cross-fade at B's first step. (Until 2026-12-03 this page also held board C, now page 3.)
function pageRoute1() {
  const X = D.describe, e = D.train.example, gA = E("g"), gB = E("g");
  let tB = 1e9;
  tw(0, 1e6, (p, T) => { const a = clamp((T - tB) / .6); [[gA, 1 - a], [gB, a]].forEach(([g, v]) => { op(g, v); g.style.display = v <= 0 ? "none" : ""; }); }, { ease: lin });
  const route = (n, name, sub, col, x) => { txt(30, 36, "ROUTE " + n + " · " + name, "t-stage", null, "start").style.fill = col; txt(x, 36, sub, "t-labm", null, "start"); };

  // ---------- board A
  L = gA; route(1, "LINES WRITTEN BY AI", "the description is written first; the audio is then made from it", "var(--reasonDark)", 356);
  const seed = E("g"); rect(30, 56, 370, 274, "card", 12, seed); badge(1, 58, 84, seed); cap(82, 89, "A SEED IS DRAWN AT RANDOM", "var(--ink)", seed);
  const reels = X.seed.map((sl, i) => { const y = 106 + i * 40; txt(48, y + 15, sl.name, "t-word", seed, "start"); txt(48, y + 30, "1 of " + sl.of, "t-sm", seed, "start").style.fontSize = "11.5px"; rect(150, y, 234, 34, "reel" + (sl.value ? " fixed" : ""), 8, seed); const t = txt(267, y + 23, "", "t-word", seed); if (sl.items.some((s) => s.length > 24)) t.style.fontSize = "13.5px"; return { sl, t }; });
  txt(215, 321, num(X.seeds) + " possible seeds", "t-sm", seed); op(seed, G);
  const teacher = E("g"); rect(450, 56, 310, 274, "tool", 12, teacher); badge(2, 478, 84, teacher); cap(502, 89, "A TEACHER AI WRITES", "var(--ink)", teacher);
  txt(605, 152, X.teachers[0][0], "t-h2", teacher); txt(605, 182, "or " + X.teachers[1][0], "t-lab", teacher); txt(605, 214, "ready-made language models", "t-sm", teacher);
  E("rect", { x: 480, y: 250, width: 250 * X.teachers[0][1] / 100 - 2, height: 14, rx: 4, fill: "var(--ink)" }, teacher); E("rect", { x: 480 + 250 * X.teachers[0][1] / 100 + 2, y: 250, width: 250 * X.teachers[1][1] / 100 - 2, height: 14, rx: 4, fill: "var(--soft)" }, teacher);
  txt(480, 286, X.teachers[0][1] + "% of the lines", "t-sm", teacher, "start"); txt(730, 286, X.teachers[1][1] + "%", "t-sm", teacher, "end"); op(teacher, G);
  const brief = E("g"); rect(810, 56, 440, 274, "cardsoft", 12, brief); cap(830, 89, "ITS BRIEF", "var(--ink)", brief); op(brief, G);
  const briefL = ["Write a spoken line whose <b>words</b> make the emotion obvious.", "Add a direction for a voice actor: who is speaking, the voice, the overall pace, pitch and energy.", "Describe the <b>whole line</b>. Never point at single words.", "Also give a pace (slow, normal or fast) and a pitch (low, normal or high)."]
    .map((s, i) => { const d = html(830, 102 + i * 56, 404, 54, tick + s, "font-size:15.5px;line-height:1.32"); d.style.opacity = 0; return d; });
  const out = E("g"); rect(30, 356, 1220, 344, "card", 12, out); cap(50, 384, "WHAT THE TEACHER WRITES", "var(--ink)", out); op(out, G);
  const lineG = E("g"); cap(50, 412, "THE LINE", "var(--tfm)", lineG); rect(50, 420, 470, 84, "seg-text", 10, lineG); html(66, 430, 440, 70, "“" + esc(e.text) + "”", "font-size:23px;font-weight:700;line-height:1.3", lineG); op(lineG, 0);
  const gate = html(50, 514, 470, 60, tick + "<b>Checked over all lines:</b> a model that only reads the text names the right emotion " + X.gate.words_alone + "% of the time. By guessing: " + X.gate.guessing + "%.", "font-size:13.5px;line-height:1.35;color:#646B7D"); gate.style.opacity = 0;
  const labCap = cap(50, 598, "LABELS", "var(--reasonDark)"); op(labCap, 0);
  const labG = [["EMOTION", e.labels.emotion, 50, 214], ["PACE", e.labels.pace, 272, 120], ["PITCH", e.labels.pitch, 400, 120]].map(([k, v, x, w]) => { const g = E("g"); rect(x, 608, w, 36, "", 18, g).setAttribute("style", "fill:#fff;stroke:var(--reason);stroke-width:1.8"); cap(x + 15, 631, k, "var(--reasonDark)", g); txt(x + w - 16, 632, v, "t-word", g, "end").style.fontSize = "17px"; op(g, 0); return { g, cx: x + w / 2 }; });
  const labNote = txt(50, 670, "the emotion is the seed's; the pace and the pitch are the teacher's", "t-sm", null, "start"); op(labNote, 0);
  const dirG = E("g"); cap(560, 412, "HOW TO SAY IT  ·  THIS BECOMES THE CLIP'S DESCRIPTION", "var(--reasonDark)", dirG); rect(560, 420, 670, 186, "seg-reason", 10, dirG); op(dirG, 0);
  const dd = FO(578, 428, 636, 174, "fo dtxt dparts"); dd.style.fontSize = "19.5px"; dd.style.lineHeight = 1.6;
  let at = 0; const dSp = e.descTokens.map((t) => { const c0 = at + (t.length - t.trimStart().length), c1 = at + t.length; at = c1; const k = X.parts.find(([p0, p1]) => Math.min(c1, p1) - Math.max(c0, p0) > 0); const s = elH("span", k ? k[2] : null, t); dd.append(s); return s; });
  const PART = [["emotion", "names the emotion", "#E4572E"], ["who", "who is speaking", "#7A4FB5"], ["voice", "the voice", "#2E7BD6"], ["pace", "the pace", "#B26B00"], ["pitch", "the pitch", "#15805A"]];
  let lx = 560; const legend = PART.map(([k, s, col]) => { const g = E("g"); E("rect", { x: lx, y: 624, width: 22, height: 6, rx: 3, fill: col }, g); txt(lx + 30, 632, s, "t-sm", g, "start").style.fontSize = "14px"; lx += 30 + s.length * 7 + 24; op(g, 0); return g; });
  const second = html(560, 648, 670, 44, "A second pass rewrites every direction, so that wording and length vary. A direction that quotes a word of its line is rejected, and repeated lines are removed: " + num(X.lines) + " lines remain.", "font-size:13.5px;line-height:1.35;color:#646B7D"); second.style.opacity = 0;

  // ---------- board B
  L = gB; route(1, "LINES WRITTEN BY AI", "the description is written first; the audio is then made from it", "var(--reasonDark)", 356);
  const ev = E("g"); rect(30, 56, 580, 644, "card", 12, ev); badge(3, 58, 84, ev); cap(82, 89, "WHY IT IS A FULL DIRECTION", "var(--ink)", ev);
  html(50, 104, 540, 96, "Before writing " + kilo(X.lines) + " descriptions we tested <b>which instructions the speech model really follows</b>: two angry lines that ask for opposite pace, 26 takes of each, with the instruction written at four lengths.", "font-size:15.5px;line-height:1.42", ev);
  cap(50, 222, "THE INSTRUCTION", "var(--muted)", ev); cap(250, 222, "ITS LENGTH", "var(--muted)", ev); cap(590, 222, "DID THE PACE FOLLOW?", "var(--muted)", ev, "end"); op(ev, G);
  const evRows = X.evidence.map((r, i) => { const y = 238 + i * 88, g = E("g"); E("line", { x1: 50, y1: y, x2: 590, y2: y, stroke: "var(--line)", "stroke-width": 1.2 }, g);
    txt(50, y + 40, r.what.split(":")[0], "t-h2", g, "start").style.fontSize = "19px"; txt(50, y + 62, r.chars + " characters", "t-sm", g, "start");
    for (let c = 0, k = 0; c < r.chars; c += 45, k++) E("rect", { x: 250, y: y + 16 + k * 13, width: Math.max(8, Math.min(45, r.chars - c) * 4), height: 8, rx: 4, fill: r.works ? "var(--reason)" : "#B4B9C8" }, g);
    const res = txt(590, y + 48, r.works ? "yes ✓" : "not reliably", "t-h2", g, "end"); res.style.fill = r.works ? "var(--reasonDark)" : "var(--soft)"; res.style.fontSize = r.works ? "24px" : "18px"; op(g, 0); return g; });
  const evFoot = html(50, 606, 540, 84, "<b>Only the full direction changed the audio.</b> So every description is a full direction, like the one the teacher just wrote.", "font-size:17px;line-height:1.4"); evFoot.style.opacity = 0;
  const sp = E("g"); rect(650, 56, 600, 644, "card", 12, sp); badge(4, 678, 84, sp); cap(702, 89, "AN OPEN SPEECH MODEL SPEAKS IT", "var(--ink)", sp); op(sp, G);
  const inL = E("g"); cap(670, 122, "THE TEXT TO SPEAK", "var(--tfm)", inL); rect(670, 130, 240, 130, "seg-text", 10, inL); html(684, 142, 214, 110, "“" + esc(e.text) + "”", "font-size:18px;font-weight:700;line-height:1.35", inL); op(inL, G);
  const inD = E("g"); cap(930, 122, "ITS INSTRUCTION: THE DESCRIPTION", "var(--reasonDark)", inD); rect(930, 130, 300, 130, "seg-reason", 10, inD); html(942, 138, 278, 118, esc(e.desc), "font-size:12.5px;line-height:1.36", inD); op(inD, G);
  const tts = E("g"); rect(800, 312, 300, 88, "tool", 12, tts); txt(950, 350, "Speech model", "t-node", tts); txt(950, 376, "Qwen3-TTS · ready-made · two voices", "t-sm", tts); op(tts, G);
  rect(670, 440, 560, 110, "ghostbox", 8);
  const au = E("g"); rect(670, 440, 560, 110, "card", 8, au); playGlyph(706, 495, 19, au); txt(1218, 462, e.clip.dur.toFixed(1) + " s", "t-sm", au, "end"); op(au, 0);
  const wv = waveform(746, 495, 440, 78, e.clip.peaks, 120, null);
  const facts = html(670, 562, 560, 44, "Two voices speak every line; takes that run on far too long are removed. <b>About " + D.sources[2].clips + " clips, " + X.hours + " hours.</b>", "font-size:14px;line-height:1.35;color:#646B7D"); facts.style.opacity = 0;
  const bann = E("g"); rect(670, 612, 560, 72, "seg-reason", 12, bann); html(688, 621, 526, 56, "<b>The audio is made from the description.</b> So the description is the reason the clip sounds the way it does.", "font-size:16px;line-height:1.38", bann); op(bann, 0);

  // ---------- the steps
  L = gA; let tSeed = 0;
  step("A seed is drawn", "Every request to the teacher AI starts from a random seed: one of 14 emotions, 30 situations, 9 registers, 12 kinds of sentence and 3 lengths. The seed is what keeps " + kilo(X.lines) + " lines different from each other. This line's emotion was “" + e.labels.emotion + "”; the other four parts are not kept with the clip, so their wheels keep turning.", (t0) => {
    ghostIn(seed, t0 + .1, .5); tSeed = t0 + .5;
    return t0 + .5 + 5 * .35 + 2.0;
  });
  tw(0, 1e6, (p, T) => reels.forEach(({ sl, t }, i) => {            // each reel spins, then the emotion stops; the others keep turning slowly
    const ts = tSeed + i * .35, n = sl.items.length;
    if (T < ts) { t.textContent = ""; return; }
    if (T < ts + 1.1) { t.textContent = sl.items[Math.floor((T - ts) / .07 + i * 5) % n]; t.style.fill = "var(--muted)"; return; }
    if (sl.value) { t.textContent = sl.value; t.style.fill = "var(--pure)"; } else { t.textContent = sl.items[Math.floor(AMB / 1.7 + i * 4) % n]; t.style.fill = "var(--muted)"; }
  }), { ease: lin });
  step("A teacher AI writes the line", "A ready-made language model gets the seed and a brief. Its first rule: the words themselves must show the emotion. We checked that this holds: a model that only reads the text names the right emotion " + X.gate.words_alone + "% of the time, against " + X.gate.guessing + "% by guessing.", (t0) => {
    const a = arrow("M400,193 L448,193", t0, .35); packet(a, pill("the seed", "grey"), t0, .6); ghostIn(teacher, t0 + .3, .4);
    ghostIn(brief, t0 + .5, .4); briefL.forEach((d, i) => tw(t0 + .9 + i * .6, .35, (p) => { d.style.opacity = p; }));
    const b = arrow("M810,193 L762,193", t0 + 3.2, .35, "wire w-ink"); packet(b, pill("the brief", "ink"), t0 + 3.2, .6); sweep(450, 56, 310, 274, "var(--ink)", t0 + 3.8, 1.1);
    const c = arrow("M605,330 L605,354", t0 + 4.9, .3, "wire w-text"); ghostIn(out, t0 + 4.9, .4); packet(c, pill("the line", "text"), t0 + 4.9, .5);
    fadeIn(lineG, t0 + 5.3, .5); tw(t0 + 6.2, .5, (p) => { gate.style.opacity = p; });
    return t0 + 7.8;
  });
  step("…and how to say it", "With the line, the teacher writes a direction for a voice actor: it names the emotion, says who is speaking and in what state, describes the voice, and gives the overall pace and pitch. This direction is the clip's description. Three labels are saved with it.", (t0) => {
    fadeIn(dirG, t0, .4); byTime(dSp, e.descTokens.map((_, i) => t0 + .5 + i * .06));
    const tH = t0 + .5 + e.descTokens.length * .06 + .5;
    PART.forEach(([k], i) => { const sp2 = dSp.filter((s) => s.classList.contains(k)); let was = null; tw(tH + i * .9, .01, (p, T, raw) => { const on = raw >= 1; if (on === was) return; was = on; sp2.forEach((s) => s.classList.toggle("on", on)); }, { ease: lin }); fadeIn(legend[i], tH + i * .9, .35); });
    const tL = tH + 5 * .9 + .2; fadeIn(labCap, tL, .3);
    labG.forEach((l, i) => pop(l.g, l.cx, 626, tL + .1 + i * .45, .45, 0)); fadeIn(labNote, tL + 1.6, .4); tw(tL + 2.2, .5, (p) => { second.style.opacity = p; });
    return tL + 4.0;
  });
  L = gB;
  step("Why a full direction?", "We first tested which instructions the speech model really follows. A one-word tag, a short phrase and a single sentence did not reliably change the pace of the audio. Only a full direction did. So every description is a full direction.", (t0) => {
    tB = t0; ghostIn(ev, t0 + .5, .5); evRows.forEach((g, i) => fadeIn(g, t0 + 1.4 + i * .9, .45)); tw(t0 + 1.4 + 4 * .9 + .3, .5, (p) => { evFoot.style.opacity = p; });
    return t0 + 1.4 + 4 * .9 + 2.2;
  });
  step("A speech model speaks it", "An open speech model reads the line and takes the description as its instruction. So the audio is made from the description: the description is the reason the clip sounds this way. Two voices speak every line: about " + D.sources[2].clips + " clips, " + X.hours + " hours.", (t0) => {
    ghostIn(sp, t0, .4); ghostIn(inL, t0 + .4, .4); ghostIn(inD, t0 + .9, .4);
    const a = arrow("M790,260 L880,310", t0 + 1.4, .35, "wire w-text"), b = arrow("M1080,260 L1020,310", t0 + 1.6, .35, "wire w-reason");
    packet(a, pill("the line", "text"), t0 + 1.5, .7); packet(b, pill("the description", "reason"), t0 + 1.8, .7);
    ghostIn(tts, t0 + 1.8, .4); sweep(800, 312, 300, 88, "var(--sound)", t0 + 2.5, 1.1);
    const c = arrow("M950,400 L950,438", t0 + 3.6, .3, "wire w-sound"); packet(c, waveChip(), t0 + 3.6, .5); fadeIn(au, t0 + 3.9, .4); tw(t0 + 4.0, .9, (p) => wv.reveal(p));
    const tPlay = t0 + 5.1; cues.push({ t: tPlay, dur: e.clip.dur, file: e.clip.file }); tw(tPlay, e.clip.dur, (p, T, raw) => wv.played(raw >= 1 ? 0 : p), { ease: lin });
    tw(tPlay + e.clip.dur + .2, .5, (p) => { facts.style.opacity = p; }); fadeIn(bann, tPlay + e.clip.dur + .9, .6);
    return tPlay + e.clip.dur + 2.6;
  });
  L = svg;
}


// ================================================================== PAGE 3: route 2, real recordings
// The recording comes first; a published description is looked up for it (an exact match, or nothing); the labels come from
// the clip itself. A clip with no exact match keeps no description and no labels, and trains on its words, plan and sound.
function pageRoute2() {
  const X = D.describe, C = X.captions, R2 = rng(3);
  txt(30, 36, "ROUTE 2 · REAL RECORDINGS", "t-stage", null, "start").style.fill = "var(--tfm)"; txt(312, 36, "the recording comes first; a published description is looked up for it", "t-labm", null, "start");
  const rec = E("g"); rect(30, 60, 330, 196, "card", 12, rec); cap(48, 86, "A REAL RECORDING", "var(--ink)", rec);
  for (let i = 0; i < 62; i++) { const h = 8 + 52 * Math.pow(R2(), 1.4); E("rect", { x: 50 + i * 4.7, y: 138 - h / 2, width: 3, height: h, rx: 1.3, class: "abar" }, rec); }
  html(48, 184, 296, 60, "An audiobook reader, an actor, or a clip of web speech. We have its audio, its speaker and its words.", "font-size:14px;color:#646B7D", rec); op(rec, G);
  const pub = E("g"); rect(920, 60, 330, 196, "tool", 12, pub); cap(938, 86, "PUBLISHED DESCRIPTIONS", "var(--ink)", pub); txt(1085, 130, "ParaSpeechCaps", "t-node", pub); txt(1085, 156, "and CapSpeech", "t-node", pub);
  html(938, 178, 296, 66, "Two public collections in which other researchers described how each recording sounds.", "font-size:14px;color:#646B7D;text-align:center", pub); op(pub, G);
  const mt = E("g"); rect(430, 60, 420, 196, "cardsoft", 12, mt); cap(450, 86, "AN EXACT MATCH, OR NOTHING", "var(--ink)", mt);
  html(450, 96, 384, 152, "<b>Audiobooks:</b> the same speaker and the same words.<br><b>Actors:</b> the same speaker, style and words.<br><b>Web speech:</b> the same clip.<br><span style='color:#E4572E;font-weight:700'>A description that fits more than one recording is dropped.</span>", "font-size:14.5px;line-height:1.5", mt); op(mt, G);
  const dsc = E("g"); rect(430, 300, 420, 110, "seg-reason", 12, dsc); cap(450, 324, "THE CLIP'S DESCRIPTION", "var(--reasonDark)", dsc); [372, 344, 356, 150].forEach((w, i) => E("rect", { x: 450, y: 336 + i * 16, width: w, height: 7, rx: 3.5, fill: "#8FD3B5" }, dsc)); txt(838, 398, "the published text, word for word", "t-sm", dsc, "end"); op(dsc, G);
  const none = E("g"); rect(30, 300, 330, 110, "cardsoft", 12, none); cap(48, 324, "NO EXACT MATCH", "var(--muted)", none);
  html(48, 334, 296, 70, "The clip gets no description and no labels. It still trains, on its words, its plan and its sound.", "font-size:14px;line-height:1.4", none); op(none, G);
  const LY = 456, labs = [["EMOTION", "The recording's own label where its collection has one (the actors); otherwise neutral."], ["PACE", "From the clip's own measured plan: slow if it is among the slowest fifth of clips, fast if among the fastest fifth."], ["PITCH", "The same way: low or high if its plan's pitch is among the lowest or the highest fifth."]].map(([k, s], i) => { const x = 30 + i * 413, g = E("g"); rect(x, LY, 393, 100, "card", 12, g); cap(x + 18, LY + 26, "LABEL · " + k, "var(--reasonDark)", g); html(x + 18, LY + 34, 360, 62, esc(s), "font-size:14px;line-height:1.38", g); op(g, G); return g; });
  const NY = 594, cnt = [[C.web, "clips of web speech"], [C.audiobooks, "audiobook clips"], [C.acted, "clips of actors"]].map(([n, s], i) => { const x = 30 + i * 300, g = E("g"); rect(x, NY, 280, 76, "cardsoft", 12, g); txt(x + 18, NY + 49, kilo(n), "t-h1", g, "start"); html(x + 150, NY + 16, 124, 48, esc(s), "font-size:13.5px;color:#646B7D", g); op(g, G); return g; });
  const tot = E("g"); rect(930, NY, 320, 76, "seg-reason", 12, tot); html(946, NY + 12, 292, 56, "<b>" + kilo(C.web + C.audiobooks + C.acted) + " real clips</b> get their description this way.", "font-size:15px;line-height:1.4", tot); op(tot, G);

  step("A real recording", "A real recording comes first: an audiobook reader, an actor, or a clip of web speech. We have its audio, its speaker and its words, but nothing yet that says how it sounds.", (t0) => {
    ghostIn(rec, t0, .5); sweep(30, 60, 330, 196, "var(--sound)", t0 + .4, 1.0);
    return t0 + 1.8;
  });
  step("A published description is looked up", "Other researchers have published descriptions of how these recordings sound. One is attached only when it matches exactly one recording: the same speaker and words, or the same clip. Without an exact match, the clip gets no description; it still trains on its words, its plan and its sound.", (t0) => {
    ghostIn(pub, t0, .5); ghostIn(mt, t0 + .6, .5);
    packet(arrow("M360,158 L428,158", t0 + .7, .3), waveChip(), t0 + .7, .6); packet(arrow("M920,158 L852,158", t0 + .9, .3, "wire w-reason"), pill("a description", "reason"), t0 + .9, .6);
    sweep(430, 60, 420, 196, "var(--reason)", t0 + 1.6, 1.0);
    packet(arrow("M640,256 L640,298", t0 + 2.7, .3, "wire w-reason"), pill("one match", "reason"), t0 + 2.7, .5); ghostIn(dsc, t0 + 3.0, .5);
    packet(arrow("M470,256 C470,318 432,355 362,355", t0 + 3.9, .45), pill("no match", "grey"), t0 + 3.9, .7); ghostIn(none, t0 + 4.4, .5);
    return t0 + 5.6;
  });
  step("Labels from the clip itself", "A clip with a description also gets three labels, taken from the clip itself: the emotion from its collection where it has one (the actors), otherwise neutral; the pace and the pitch from its own measured plan.", (t0) => {
    labs.forEach((g, i) => ghostIn(g, t0 + .2 + i * .7, .45));
    return t0 + .2 + 3 * .7 + 1.0;
  });
  step("How many", "About " + kilo(C.web + C.audiobooks + C.acted) + " real clips get their description this way, most of them speech from the web.", (t0) => {
    cnt.forEach((g, i) => ghostIn(g, t0 + .2 + i * .45, .45)); ghostIn(tot, t0 + 1.7, .5);
    return t0 + 3.0;
  });
}

// ================================================================== PAGE 4: from one clip to one training row
function pageRow() {
  const e = D.train.example, n = e.words.length, M = e.measured;
  rect(30, 22, 1220, 96, "ghostbox", 8);
  const clipG = E("g"); rect(30, 22, 1220, 96, "card", 8, clipG); playGlyph(68, 70, 19, clipG); op(clipG, 0);
  const WX = 106, WW = 600, wordR = M.map((m, i) => { const r = E("rect", { x: WX + m.t0 / e.clip.dur * WW, y: 32, width: (m.t1 - m.t0) / e.clip.dur * WW, height: 76, rx: 4, fill: i % 2 ? "#DCEBDF" : "#C4E3CF" }); op(r, 0); return r; });
  const wv = waveform(WX, 70, WW, 66, e.clip.peaks, 150, null);
  const q = html(728, 34, 512, 76, "<div style='font-size:20px;font-weight:700;line-height:1.3'>“" + esc(e.text) + "”</div><div style='font-size:13.5px;color:#646B7D;margin-top:4px'>" + e.clip.dur.toFixed(1) + " seconds · " + esc(e.source) + "</div>", ""); q.style.opacity = 0;
  // time and measure
  const X0 = 190, COL = 76, ROWY = [180, 214, 248, 282], RL = ["starts–ends, s", "pitch, Hz", "length, frames", "loudness, dB"];
  const mcap = ghost(cap(40, 142, "TIME EVERY WORD, THEN MEASURE IT", "var(--ink)"));
  const toolT = E("g"); rect(40, 152, 138, 22, "tool", 11, toolT); txt(109, 167, "ready-made tools", "t-sm", toolT).style.fontSize = "11.5px"; op(toolT, G);
  const heads = e.words.map((w, i) => { const t = txt(X0 + (i + .5) * COL, 170, bare(w), "t-word"); if (bare(w).length > 8) t.style.fontSize = "12.5px"; op(t, 0); return t; });
  const rl = RL.map((s, r) => ghost(txt(40, ROWY[r] + 20, s, "t-sm", null, "start")));
  const cells = ROWY.map((y, r) => M.map((m, i) => { const g = E("g"); rect(X0 + i * COL + 2, y, COL - 4, 30, "cellbg", 5, g); txt(X0 + (i + .5) * COL, y + 20, r === 0 ? m.t0.toFixed(1) + "–" + m.t1.toFixed(1) : String(r === 1 ? m.hz : r === 2 ? m.fr : Math.round(m.db)).replace("-", "−"), "t-meas", g).style.fontSize = r === 0 ? "12px" : "14.5px"; op(g, 0); return g; }));
  const hot = [0, 1].map((i) => { const r = rect(X0 + i * COL, ROWY[1] - 2, COL, 34, "hl", 6); op(r, 0); return r; });
  // this voice's own pitch scale
  const sc = E("g"); rect(830, 130, 420, 190, "cardsoft", 12, sc); cap(846, 154, "THIS VOICE'S OWN PITCH SCALE  ·  16 STEPS", "var(--ink)", sc);
  const SX = 850, SW = 380 / 16, SY = 232;
  for (let k = 0; k < 16; k++) { E("rect", { x: SX + k * SW + 1, y: SY, width: SW - 2, height: 26, rx: 4, fill: "var(--reason)", "fill-opacity": (.14 + .86 * (k + 1) / 16).toFixed(2) }, sc); txt(SX + (k + .5) * SW, SY + 18, String(k), "t-num", sc).style.fontSize = "11.5px"; }
  [[1, D.pitchEdgesHz[0]], [8, D.pitchEdgesHz[7]], [15, D.pitchEdgesHz[14]]].forEach(([k, hz]) => { E("line", { x1: SX + k * SW, y1: SY + 26, x2: SX + k * SW, y2: SY + 34, stroke: "var(--muted)", "stroke-width": 1.4 }, sc); txt(SX + k * SW, SY + 48, Math.round(hz) + " Hz", "t-sm", sc).style.fontSize = "11.5px"; });
  html(846, 286, 392, 32, "The steps are fitted to this voice: step 15 means “among its highest words”.", "font-size:12.5px;color:#646B7D;line-height:1.25", sc); op(sc, G);
  const mark = [[0, 15], [1, 8]].map(([i, k]) => { const g = E("g"), cx = SX + (k + .5) * SW; E("path", { d: `M${cx},${SY - 30} L${cx},${SY - 4}`, class: "wire w-ink", "marker-end": "url(#ahk)" }, g); txt(k > 12 ? cx + 14 : cx, SY - 38, bare(e.words[i]) + " · " + M[i].hz + " Hz", "t-word", g, k > 12 ? "end" : "middle").style.fontSize = "13.5px"; op(g, 0); return g; });
  // the plan
  const pcap = ghost(cap(40, 344, "THE PLAN: EVERY MEASUREMENT BECOMES A STEP", "var(--reasonDark)"));
  const P = planGrid(40, 352, 760, 118, e.plan, e.words, { lw: 150, wordRow: false, rowNames: ["pitch step, 0–15", "length step, 0–15", "loudness step, 0–7"] });
  const pn = E("g"); rect(830, 340, 420, 130, "cardsoft", 12, pn); html(846, 350, 392, 114, "<b>A step, not a value.</b> " + M[0].hz + " Hz is among this voice's highest words, so it becomes step " + e.plan[0][0] + ". For a higher voice the same " + M[0].hz + " Hz would be an ordinary step.<br><span style='color:#646B7D'>Loudness also uses this voice's own scale; length uses one scale for all voices.</span>", "font-size:13.5px;line-height:1.36", pn); op(pn, G);
  // the codec
  const ccap = ghost(cap(40, 494, "THE SOUND BECOMES CODES", "var(--sound)"));
  const codec = E("g"); rect(40, 502, 134, 84, "tool", 12, codec); txt(107, 540, "The codec", "t-node", codec).style.fontSize = "17px"; txt(107, 560, "ready-made", "t-sm", codec); op(codec, G);
  rect(190, 502, 880, 84, "ghostbox", 4);
  const F = frameGrid(190, 502, 880, 84, e.codes, e.frames);
  const ins = E("g"); rect(1086, 484, 164, 120, "card", 10, ins); cap(1098, 504, "FRAME 31 · 10 CODES", "var(--ink)", ins).style.fontSize = "9.5px";
  e.codes[30].forEach((c, k) => { txt(1098 + (k % 2) * 72 + 34, 524 + Math.floor(k / 2) * 16, String(c), "t-num", ins).style.fill = k ? "#B26B00" : "var(--pure)"; }); op(ins, 0);
  const frRing = rect(F.x(30) - F.cw / 2 - 1, 500, F.cw + 2, 88, "hl", 3); op(frRing, 0);
  // the row
  const rcap = ghost(cap(40, 614, "ONE TRAINING ROW", "var(--ink)")), reasonTok = e.descTokens.length + e.labelTokens.length + 4 * n;
  const BL = [["TEXT", e.textTokens.length + " tokens", 170, "seg-text"], ["DESCRIPTION", e.descTokens.length + " tokens", 330, "seg-reason"], ["LABELS", e.labelTokens.length + " tokens", 170, "seg-reason"], ["PLAN", n + " words × 4 tokens", 230, "seg-reason"], ["SOUND", e.frames + " frames × 10 codes", 270, "seg-sound"]];
  let bx = 40; const blocks = BL.map(([t, s, w, cls]) => { const g = E("g"); rect(bx, 628, w, 64, cls, 10, g); txt(bx + w / 2, 656, t, "t-word", g).style.fontSize = "16px"; txt(bx + w / 2, 676, s, "t-sm", g); op(g, G); const o = { g, cx: bx + w / 2 }; bx += w + 10; return o; });
  const rowLine = rect(34, 622, 1222, 76, "stripline", 14); op(rowLine, 0);

  step("One clip", "We follow one real clip of the data through every step. It is a line written by AI (route 1, page 2), so it already has its words, its description and its labels.", (t0) => {
    fadeIn(clipG, t0, .5); tw(t0 + .3, .9, (p) => wv.reveal(p)); tw(t0 + .5, .5, (p) => { q.style.opacity = p; });
    const tPlay = t0 + 1.4; cues.push({ t: tPlay, dur: e.clip.dur, file: e.clip.file }); tw(tPlay, e.clip.dur, (p, T, raw) => wv.played(raw >= 1 ? 0 : p), { ease: lin });
    const tE = tPlay + e.clip.dur + .3; ghostIn(rcap, tE, .4); [0, 1, 2].forEach((k) => pop(blocks[k].g, blocks[k].cx, 660, tE + k * .35));
    return tE + 3 * .35 + .9;
  });
  step("Time every word", "A ready-made word timer lines the text up with the audio and finds where each word starts and ends.", (t0) => {
    ghostIn(mcap, t0, .4); ghostIn(toolT, t0, .4); ghostIn(rl[0], t0 + .3, .3);
    M.forEach((m, i) => { const ti = t0 + .5 + i * .28; fadeIn(wordR[i], ti, .3); fadeIn(heads[i], ti + .1, .25); fadeIn(cells[0][i], ti + .2, .25); packet(freePath(`M${WX + (m.t0 + m.t1) / 2 / e.clip.dur * WW},110 L${X0 + (i + .5) * COL},176`), pill(bare(e.words[i]), "grey"), ti, .5); });
    return t0 + .5 + n * .28 + 1.2;
  });
  step("Measure every word", "For each word, three things are measured from the audio: its pitch in hertz, its length in frames (a frame is about 1/21 of a second) and its loudness in decibels.", (t0) => {
    [1, 2, 3].forEach((r, k) => { ghostIn(rl[r], t0 + k * 1.1, .3); M.forEach((m, i) => fadeIn(cells[r][i], t0 + .2 + k * 1.1 + i * .07, .25)); });
    return t0 + 3 * 1.1 + 1.2;
  });
  step("Measurements become steps", "Each value becomes a step. “" + bare(e.words[0]) + "” at " + M[0].hz + " Hz is among this voice's highest words: pitch step " + e.plan[0][0] + ". “" + bare(e.words[1]) + "” at " + M[1].hz + " Hz is in the middle of its range: step " + e.plan[1][0] + ". These steps are the plan.", (t0) => {
    ghostIn(sc, t0, .5); hot.forEach((r, i) => tw(t0 + .6 + i * 1.3, .3, (p, T) => op(r, T > t0 + 4.6 ? 0 : p)));
    mark.forEach((g, i) => fadeIn(g, t0 + 1.0 + i * 1.3, .4));
    ghostIn(pcap, t0 + 3.2, .4); ghostIn(pn, t0 + 3.4, .5); P.rowLab.forEach((l) => ghostIn(l, t0 + 3.2, .3));
    for (let i = 0; i < n; i++) { const ti = t0 + 3.6 + i * .3; if (i < 2) packet(freePath(`M${X0 + (i + .5) * COL},312 L${P.x(i)},352`), pill("step " + e.plan[i][0], "reason"), ti - .3, .5); P.grow(i, ti); }
    pop(blocks[3].g, blocks[3].cx, 660, t0 + 3.6 + n * .3 + .2);
    return t0 + 3.6 + n * .3 + 1.6;
  });
  step("The sound becomes codes", "A ready-made codec turns the sound into numbers: 10 codes for every frame. The first code of a frame carries the sound of the words; the other nine, the voice and the fine detail. This clip: " + e.frames + " frames, " + num(e.frames * 10) + " codes.", (t0) => {
    ghostIn(ccap, t0, .4); ghostIn(codec, t0 + .2, .4); packet(freePath("M400,118 C300,300 107,380 107,500"), waveChip(), t0 + .2, 1.0); sweep(40, 502, 134, 84, "var(--sound)", t0 + 1.1, .9);
    arrow("M174,544 L188,544", t0 + 1.9, .2, "wire w-sound");
    F.byTime(Array.from({ length: e.frames }, (_, i) => t0 + 2.1 + i * (2.6 / e.frames)));
    fadeIn(frRing, t0 + 4.9, .3); fadeIn(ins, t0 + 5.1, .4); pop(blocks[4].g, blocks[4].cx, 660, t0 + 5.6);
    return t0 + 7.0;
  });
  step("One training row", "Text, reasoning and sound, joined into one sequence: " + e.textTokens.length + " text tokens, " + reasonTok + " reasoning tokens, " + e.frames + " frames of sound. Every one of the " + D.train.clips + " clips becomes a row like this; the clips without a description have no description block.", (t0) => {
    fadeIn(rowLine, t0 + .2, .5); glow(34, 622, 1222, 76, t0 + .3, t0 + 2.6, "var(--pure)");
    return t0 + 2.8;
  });
}

// ================================================================== PAGE 5: how the model learns
function pageLearn() {
  const e = D.train.example, ST = D.train.stages;
  rect(30, 30, 1220, 198, "stripline", 14);
  const tagG = E("g"); rect(46, 20, 164, 22, "", 11, tagG).style.fill = "var(--ink)"; cap(60, 35, "ONE TRAINING ROW", "#fff", tagG);
  const SG = { text: [42, 190], desc: [240, 330], labels: [578, 150], plan: [736, 290], frames: [1034, 204] };
  [["text", "seg-text", "TEXT", "var(--tfm)"], ["desc", "seg-reason", "DESCRIPTION", "var(--reasonDark)"], ["labels", "seg-reason", "LABELS", "var(--reasonDark)"], ["plan", "seg-reason", "PLAN  ·  one column per word", "var(--reasonDark)"], ["frames", "seg-sound", "SOUND FRAMES", "var(--sound)"]].forEach(([k, cls, lab, col]) => segBox(SG[k][0], 46, SG[k][1], 170, cls, lab, col).solid());
  tokenChips(52, 72, 172, 140, e.textTokens, e.textTokens.map(() => -1), 15);
  const dSp = descText(250, 70, 312, 142, e.descTokens, 0, e.descTokens.map(() => -1), 12.5);
  labelChips(588, 76, 130, e.labels, false, [-1, -1, -1]);
  const P = planGrid(740, 74, 282, 136, e.plan, e.words, { lw: 60, wordRow: false }); P.full();
  const F = frameGrid(1044, 74, 184, 132, e.codes, e.frames); F.show(e.frames);
  const veil = rect(0, 34, 0, 190, "veil", 8), marker = E("line", { x1: 0, y1: 24, x2: 0, y2: 234, class: "marker" }); op(veil, 0); op(marker, 0);
  const mtag = E("g"); rect(-34, 236, 68, 20, "", 10, mtag).style.fill = "var(--ink)"; cap(0, 250, "MARKER", "#fff", mtag, "middle"); op(mtag, 0);
  // the model, its guess, the error
  const mdl = nodeBox(250, 322, 300, 128, "model", "THE MODEL", ["the core and the sound head"], null); op(mdl, G);
  const sg = E("g"); rect(640, 322, 250, 56, "slot", 10, sg); cap(654, 342, "ITS GUESS", "var(--muted)", sg); rect(640, 394, 250, 56, "slot", 10, sg); cap(654, 414, "THE TRUE NEXT PIECE", "var(--muted)", sg); op(sg, G);
  const guess = E("g"); rect(740, 346, 136, 26, "", 8, guess).setAttribute("style", "fill:url(#hatch);stroke:var(--ink);stroke-width:1.4"); txt(808, 364, "?", "t-num", guess); op(guess, 0);
  const er = E("g"); E("rect", { x: 962, y: 282, width: 288, height: 232, rx: 12, fill: "#fff", stroke: "var(--sound)", "stroke-width": 2 }, er); cap(980, 306, "THE ERROR", "var(--sound)", er); op(er, G);
  const erFlash = E("rect", { x: 962, y: 282, width: 288, height: 232, rx: 12, fill: "var(--sound)" }); op(erFlash, 0);
  const curveP = E("path", { class: "curve", d: "" }), valG = E("g"), erT = ghost(txt(1106, 500, "how far the guess is from the truth", "t-sm"));
  const adjT = ghost(txt(750, 566, "adjust the weights, so that the next guess is closer", "t-labm"));
  // the three training steps
  const PW = 393, pills = ST.map((s, k) => { const x = 30 + k * 413, g = E("g"); rect(x, 600, PW, 96, "pillbg", 16, g); badge(k + 1, x + 30, 632, g, "var(--reasonDark)"); txt(x + 54, 639, s.name.replace(/^\d\s+/, ""), "t-h2", g, "start"); txt(x + 26, 666, ["from the text and the sound alone", "the labels and the plan join", "the description joins"][k], "t-lab", g, "start"); txt(x + 26, 686, s.steps + " · " + s.data, "t-sm", g, "start"); op(g, G); return { g, cx: x + PW / 2 }; });
  const segVeil = ["desc", "labels", "plan"].map((k) => { const r = rect(SG[k][0], 46, SG[k][1], 170, "veil", 9); op(r, 0); return r; });

  const dk = e.descTokens.findIndex((tk, i) => i > 4 && tk.trim().length > 5), dAt = toSvg(dSp[dk], 0, .5) || [300, 110];
  const stops = [{ x: dAt[0] - 2, y: dAt[1], truth: "“" + e.descTokens[dk].trim() + "”", kind: "reason" },
                 { x: P.x(2) - P.cw / 2, y: P.rows[0] + 12, truth: "pitch step " + e.plan[2][0], kind: "reason" },
                 { x: F.x(30) - F.cw / 2, y: 110, truth: "code " + e.codes[30][0], kind: "sound" }];
  const setMark = (x) => { marker.setAttribute("x1", x); marker.setAttribute("x2", x); veil.setAttribute("x", x + 2); veil.setAttribute("width", Math.max(0, 1246 - x)); mtag.setAttribute("transform", `translate(${x} 0)`); };
  let aRead;
  step("The model sees the row up to a marker", "In training the whole row is known. The model is shown only the part before a marker; everything after it is hidden.", (t0) => {
    tw(t0 + .2, .9, (p, T, raw) => { setMark(lerp(40, stops[0].x, p)); op(marker, clamp(raw * 4)); op(veil, clamp(raw * 4)); op(mtag, clamp(raw * 4)); });
    ghostIn(mdl, t0 + .9, .4); aRead = arrow("M400,228 L400,320", t0 + 1.1, .4, "wire w-ink");
    ghostIn(ghost(txt(412, 280, "the row, up to the marker", "t-sm", null, "start")), t0 + 1.1, .4);
    packet(aRead, pill("the row so far", "grey"), t0 + 1.5, .6);
    return t0 + 2.8;
  });
  step("It guesses the next piece", "The model guesses the piece that comes right after the marker. The guess is compared with the piece that is really there. This is done for every piece of the row: a word of the description, a step of the plan, a sound code.", (t0) => {
    ghostIn(sg, t0, .4); arrow("M550,350 L638,350", t0 + .3, .3, "wire w-ink"); ghostIn(er, t0 + .5, .4); ghostIn(erT, t0 + .5, .4); arrow("M890,386 L960,386", t0 + 1.4, .3, "wire w-sound");
    let prev = stops[0].x;
    stops.forEach((s, k) => {
      const ts = t0 + .2 + k * 3.3, from = prev; prev = s.x;
      if (k) { tw(ts, .7, (p) => setMark(lerp(from, s.x, p)), { mod: true }); packet(aRead, pill("the row so far", "grey"), ts + .7, .5); }
      const g2 = E("g"); E("rect", { x: 700, y: 418, width: 176, height: 26, rx: 8, fill: `var(${KIND[s.kind][1]})`, stroke: `var(${KIND[s.kind][0]})`, "stroke-width": 1.5 }, g2); txt(788, 436, s.truth, "t-num", g2); op(g2, 0);
      packet(freePath(`M${s.x + 14},${s.y} C${s.x + 14},330 600,440 788,431`), pill(s.truth, s.kind), ts + 1.2, .9);
      tw(ts + 1.3, .3, (p, T) => op(guess, T > ts + 3.15 && k < 2 ? 0 : p), { mod: k > 0 }); tw(ts + 2.1, .25, (p, T) => op(g2, T > ts + 3.15 && k < 2 ? 0 : p));
      tw(ts + 2.3, .7, (p, T, raw) => op(erFlash, raw <= 0 || raw >= 1 ? 0 : .45 * Math.sin(raw * Math.PI)), { ease: lin, mod: k > 0 });
    });
    glow(250, 322, 300, 128, t0 + .6, t0 + 10, "var(--ink)");
    return t0 + .2 + 3 * 3.3 + .4;
  });
  step("The error adjusts the weights", "How far the guess is from the truth is the error. It flows back into the model and nudges its weights, so that the next guess is a little closer. Then the next piece, the next clip, millions of times.", (t0) => {
    const aAdj = arrow("M1106,514 L1106,542 L400,542 L400,452", t0 + .1, .8, "wire w-sound"); ghostIn(adjT, t0 + .4, .4);
    for (let k = 0; k < 3; k++) { const d = E("circle", { r: 7, fill: "var(--sound)" }); op(d, 0); packet(aAdj, d, t0 + .9 + k * 1.0, .9); }
    return t0 + 4.2;
  });
  const cu2 = ST[1].curve, cu3 = ST[2].curve;
  step("Three training steps", "The same loop runs three times. First on the text and the sound alone: the model learns to speak. Then the labels and the plan join, then the description. The curve is the real error of the transformer in steps 2 and 3.", (t0) => {
    fadeOut(marker, t0, .3); fadeOut(veil, t0, .3); fadeOut(mtag, t0, .3);
    const T0 = t0 + .4, DUR = 2.0;
    pills.forEach((Pp, k) => { pop(Pp.g, Pp.cx, 648, T0 + k * DUR, .45); tw(0, 1e6, (p, T) => { const on = T >= T0 + k * DUR && T < T0 + (k + 1) * DUR; Pp.g.firstChild.style.stroke = on ? "var(--pure)" : ""; Pp.g.firstChild.style.strokeWidth = on ? 3 : ""; }, { ease: lin }); });
    tw(0, 1e6, (p, T) => { const k = T < T0 ? -1 : Math.min(3, Math.floor((T - T0) / DUR)); op(segVeil[0], k === 0 || k === 1 ? 1 : 0); op(segVeil[1], k === 0 ? 1 : 0); op(segVeil[2], k === 0 ? 1 : 0); }, { ease: lin });
    const all = cu2.train.concat(cu3.train).map((c) => c[1]).concat(cu2.val.map((c) => c[1])), lo = Math.min(...all) - 1, hi = Math.min(Math.max(...all), 75), totS = cu2.steps + cu3.steps;
    const CX = (s) => 980 + 252 * s / totS, CYy = (v) => 336 + 140 * (1 - (Math.min(v, hi) - lo) / (hi - lo));
    const pts = cu2.train.map(([s, v]) => [CX(s), CYy(v), s]).concat(cu3.train.map(([s, v]) => [CX(cu2.steps + s), CYy(v), cu2.steps + s]));
    const vals = cu2.val.map(([s, v]) => [s, v]).concat(cu3.val.map(([s, v]) => [cu2.steps + s, v])).map(([s, v]) => { const c = E("circle", { cx: CX(s), cy: CYy(v), r: 3, fill: "var(--sound)" }, valG); op(c, 0); return [s, c]; });
    const div = E("g", {}, valG); E("line", { x1: CX(cu2.steps), y1: 316, x2: CX(cu2.steps), y2: 480, stroke: "var(--line)", "stroke-width": 1.4 }, div); txt(CX(cu2.steps / 2), 330, "step 2", "t-sm", div); txt(CX(cu2.steps + cu3.steps / 2), 330, "step 3", "t-sm", div); op(div, 0); fadeIn(div, T0 + DUR, .4);
    let lastN = -1;
    tw(T0 + DUR, 2 * DUR, (p, T, raw) => { const sN = raw * totS; let m = 0; while (m < pts.length && pts[m][2] <= sN) m++; if (m === lastN) return; lastN = m; curveP.setAttribute("d", m > 1 ? "M" + pts.slice(0, m).map((c) => c[0].toFixed(1) + "," + c[1].toFixed(1)).join(" L") : ""); vals.forEach(([s, c]) => op(c, s <= sN ? 1 : 0)); }, { ease: lin });
    tw(0, 1e6, (p, T) => { const s = T < T0 + DUR ? "how far the guess is from the truth" : "line: clips it trains on · dots: clips it never saw"; if (erT.textContent !== s) erT.textContent = s; }, { ease: lin });
    return T0 + 3 * DUR + 1.4;
  });
}

// ================================================================== PAGE 6: inference, thinking
function seedCount(v) { let a = 0, k = 0; for (const tk of v.descTokens) { if (a >= v.written.seed) break; a += tk.length; k++; } return k; }
function pageThink() {
  const ex = D.flow[0], v = ex.variants[I.v], w = v.written, N = ex.words.length, nd = v.descTokens.length, seedN = seedCount(v);
  const tin = E("g"); rect(30, 26, 300, 86, "kept", 12, tin); cap(46, 48, "TEXT IN", "var(--tfm)", tin); html(46, 54, 270, 54, esc(ex.text), "font-size:17px;font-weight:700;line-height:1.3", tin); op(tin, G);
  const win = E("g"); rect(350, 26, 560, 86, w.emotion ? "optbox" : "optoff", 12, win); cap(366, 48, "WE WRITE IN  (optional)", w.emotion ? "var(--you)" : "var(--muted)", win);
  html(366, 54, 530, 54, w.emotion ? "<b>the emotion: " + esc(w.emotion) + "</b>, and the first words of the description:<br>“" + esc(short(w.seedText, 68)) + "”" : "Nothing this time: the model decides everything itself.", "font-size:14.5px;line-height:1.4;color:" + (w.emotion ? "#7A4FB5" : "#646B7D"), win); op(win, G);
  html(930, 30, 320, 80, "<b>" + esc(v.model) + "</b><br><span style='color:#646B7D'>a recorded run, replayed: its real " + TOK + "s</span>", "font-size:14.5px;line-height:1.4");
  rect(30, 150, 1220, 238, "ghostbox", 14); const line = rect(30, 150, 1220, 238, "stripline", 14); op(line, 0);
  const tagG = E("g"); rect(46, 140, 600, 22, "", 11, tagG).style.fill = "var(--ink)"; cap(60, 155, "THE SEQUENCE SO FAR  ·  EVERYTHING READ OR WRITTEN IS FED BACK IN", "#fff", tagG); op(tagG, 0);
  const SG = { text: [42, 180], desc: [230, 380], labels: [618, 150], plan: [776, 462] }, sb = {};
  [["text", "seg-text", "TEXT", "var(--tfm)"], ["desc", "seg-reason", "DESCRIPTION", "var(--reasonDark)"], ["labels", "seg-reason", "LABELS", "var(--reasonDark)"], ["plan", "seg-reason", "PLAN  ·  one column per word", "var(--reasonDark)"]].forEach(([k, cls, lab, col]) => { sb[k] = segBox(SG[k][0], 166, SG[k][1], 208, cls, lab, col); });
  const tT = [], dT = [], lT = [1e9, 1e9, 1e9], pT = [];
  tokenChips(54, 196, 160, 170, ex.textTokens, tT, 17);
  const dSp = descText(242, 194, 358, 174, v.descTokens, seedN, dT, 15), chips = labelChips(628, 204, 130, v.labels, !!w.emotion, lT, 30);
  const P = planGrid(782, 196, 448, 168, v.plan, ex.words, { lw: 62 });
  const core = nodeBox(490, 520, 300, 150, "model", "THE CORE", ["a " + v.model.split(",")[0].toLowerCase() + " in this run;", "a Mamba core works the same way"], null); op(core, G);
  const loopG = E("g", { transform: "translate(640 452)" }); E("path", { d: "M14 0 a14 14 0 1 1 -14 -14 m -6 -6 l 6 6 l -6 6", fill: "none", stroke: "var(--reason)", "stroke-width": 3.4, "stroke-linecap": "round" }, loopG); op(loopG, 0);
  const how = E("g"); rect(30, 440, 380, 240, "cardsoft", 14, how); cap(50, 468, "THE THINK LOOP", "var(--reasonDark)", how);
  ["It reads everything so far.", "It writes one " + TOK + ".", "The " + TOK + " is added, and it reads again."].forEach((s, i) => { badge(i + 1, 64, 506 + i * 56, how, "var(--reasonDark)"); html(90, 492 + i * 56, 304, 50, esc(s), "font-size:17px;font-weight:600;line-height:1.3", how); }); op(how, G);
  const cnt = E("g"), cN = txt(1040, 600, "0", "t-big", cnt); cN.style.fontSize = "64px"; cN.style.fill = "var(--reasonDark)"; txt(1040, 636, TOK + "s of reasoning written by the model", "t-labm", cnt); op(cnt, G);

  step("Text in", w.emotion ? "The line goes in as text. This time we also write in the emotion, " + w.emotion + ", and the first words of the description: the purple parts." : "The line goes in as text " + TOK + "s. Nothing else is given: the model must decide by itself how to say it.", (t0) => {
    ghostIn(tin, t0, .4); if (w.emotion) ghostIn(win, t0 + .5, .5);
    const a = arrow("M132,112 L132,164", t0 + .7, .35, "wire w-text"); packet(a, pill(short(ex.text, 18), "text"), t0 + .7, .6); sb.text.on(t0 + 1.1); fadeIn(line, t0 + 1.0, .5); fadeIn(tagG, t0 + 1.2, .5);
    ex.textTokens.forEach((_, i) => { tT[i] = t0 + 1.4 + i * .11; });
    return t0 + 1.4 + ex.textTokens.length * .11 + .8;
  });
  let aRead, coreOn = 0, tEnd = 0;
  step("The description, " + TOK + " by " + TOK, "The core reads everything so far and writes one " + TOK + ". That " + TOK + " is added to the sequence and fed back in. " + nd + " " + TOK + "s later the description says how the line should sound." + (seedN ? " The purple words were written in by us; the model carries on from them." : ""), (t0) => {
    ghostIn(core, t0, .4); ghostIn(how, t0 + .1, .5); ghostIn(cnt, t0 + .2, .4); coreOn = t0 + .3;
    let ts = t0 + .5;
    if (seedN) { const aw = arrow("M510,112 L510,164", t0 + .1, .35, "wire w-you"); packet(aw, pill("“" + short(w.seedText, 30) + "”", "you"), t0 + .2, .8); sb.desc.on(t0 + .9); for (let i = 0; i < seedN; i++) dT[i] = t0 + 1.0; ts = t0 + 2.0; } else sb.desc.on(ts);
    aRead = arrow("M560,388 L560,518", ts, .4, "wire w-ink"); arrow("M720,518 L720,390", ts + .1, .4, "wire w-ink"); fadeIn(loopG, ts + .2, .4);
    ghostIn(ghost(txt(548, 458, "reads everything so far", "t-sm", null, "end")), ts, .4); ghostIn(ghost(txt(732, 458, "writes the next " + TOK, "t-sm", null, "start")), ts + .1, .4);
    const slow = Math.min(3, nd - seedN);
    for (let k = 0; k < slow; k++) {
      const i = seedN + k, tk = ts + .6 + k * 1.5, at = toSvg(dSp[i]) || [500, 280];
      packet(aRead, pill("everything so far", "grey"), tk, .5);
      packet(freePath(`M720,518 L720,404 L${at[0]},404 L${at[0]},${at[1]}`), pill(v.descTokens[i].trim(), "reason"), tk + .6, .8); dT[i] = tk + 1.35;
    }
    const tS = ts + .6 + slow * 1.5; for (let i = seedN + slow; i < nd; i++) dT[i] = tS + (i - seedN - slow) * .065;
    return tS + Math.max(0, nd - seedN - slow) * .065 + .8;
  });
  step("Three labels", w.emotion ? "Next come three labels. We wrote the emotion in; the model chose the pace and the pitch to go with it." : "Next it writes three labels: an emotion, a pace and a pitch. All three are its own choice.", (t0) => {
    sb.labels.on(t0 + .1); const vals = [v.labels.emotion, v.labels.pace, v.labels.pitch];
    for (let i = 0; i < 3; i++) {
      const ti = t0 + .3 + i * 1.2;
      if (i === 0 && w.emotion) packet(freePath(`M693,112 L693,${chips[0].at[1]}`), pill(w.emotion, "you"), ti, .7);
      else { packet(aRead, pill("everything so far", "grey"), ti, .4); packet(freePath(`M720,518 L720,404 L${chips[i].at[0]},404 L${chips[i].at[0]},${chips[i].at[1]}`), pill(vals[i], "reason"), ti + .4, .7); }
      lT[i] = ti + 1.0;
    }
    return t0 + .3 + 3 * 1.2 + .7;
  });
  step("A plan for every word", "Last, a plan: for every word its pitch, its length and its loudness, each as a step. The reasoning is ordinary text, so any part of it can be read, or written in by us.", (t0) => {
    sb.plan.on(t0 + .1); P.rowLab.forEach((l) => ghostIn(l, t0 + .1, .3));
    const pt = (i) => { const p = v.plan[i]; return "pitch " + (p[0] == null ? "–" : p[0]) + " · length " + p[1] + " · loud " + p[2]; };
    for (let i = 0; i < N; i++) {
      if (i < 2) { const tk = t0 + .4 + i * 1.4; packet(aRead, pill("everything so far", "grey"), tk, .4); packet(freePath(`M720,518 L720,404 L${P.x(i)},404 L${P.x(i)},${P.top + 30}`), pill(pt(i), "reason"), tk + .45, .75); pT[i] = tk + 1.15; }
      else pT[i] = t0 + .4 + 2 * 1.4 + (i - 2) * .2;
      P.grow(i, pT[i]);
    }
    tEnd = t0 + .4 + 2 * 1.4 + (N - 2) * .2;
    return tEnd + 1.0;
  });
  glow(490, 520, 300, 150, coreOn, tEnd + .3, "var(--ink)");
  const perLab = v.labelTokens.length / 3;
  tw(0, 1e6, (p, T) => {       // the loop turns while the core writes; the counter follows what is on the board
    loopG.setAttribute("transform", `translate(640 452) rotate(${T > coreOn && T < tEnd + .3 ? (AMB * 300) % 360 : 0})`);
    let c = 0; dT.forEach((x, i) => { if (i >= seedN && T >= x) c++; }); lT.forEach((x, i) => { if (T >= x && !(i === 0 && w.emotion)) c += perLab; }); pT.forEach((x) => { if (T >= x) c += 4; });
    cN.textContent = Math.round(c);
  }, { ease: lin });
}

// ================================================================== PAGE 7: inference, speaking
function pageSpeak() {
  const ex = D.flow[0], v = ex.variants[I.v], w = v.written;
  rect(30, 26, 1220, 204, "stripline", 14);
  const tagG = E("g"); rect(46, 16, 196, 22, "", 11, tagG).style.fill = "var(--ink)"; cap(60, 31, "THE SEQUENCE SO FAR", "#fff", tagG);
  const SG = { text: [42, 150], rea: [200, 250], plan: [458, 432], frames: [898, 340] }, sb = {};
  [["text", "seg-text", "TEXT", "var(--tfm)"], ["rea", "seg-reason", "DESCRIPTION AND LABELS", "var(--reasonDark)"], ["plan", "seg-reason", "PLAN", "var(--reasonDark)"], ["frames", "seg-sound", "SOUND FRAMES", "var(--sound)"]].forEach(([k, cls, lab, col]) => { sb[k] = segBox(SG[k][0], 42, SG[k][1], 176, cls, lab, col); if (k !== "frames") sb[k].solid(); });
  tokenChips(50, 68, 136, 146, ex.textTokens, ex.textTokens.map(() => -1), 12.5);
  html(210, 66, 232, 114, (w.seed ? "<span style='color:#7A4FB5;font-weight:700'>" + esc(v.desc.slice(0, w.seed)) + "</span>" + esc(v.desc.slice(w.seed)) : esc(v.desc)), "font-size:10.5px;line-height:1.28;overflow:hidden;height:114px");
  html(210, 186, 232, 28, "<b style='color:" + (w.emotion ? "#7A4FB5" : "#1C1E2B") + "'>" + esc(v.labels.emotion) + "</b> · " + esc(v.labels.pace) + " · " + esc(v.labels.pitch), "font-size:14px;font-weight:600");
  const P = planGrid(464, 64, 420, 148, v.plan, ex.words, { lw: 58 }); P.full();
  const F = frameGrid(908, 70, 320, 138, v.codes, v.frames), fCount = txt(1228, 60, "", "t-sm", null, "end");
  const core = nodeBox(120, 330, 280, 130, "model", "THE CORE", ["the same core as on the last page"], null); op(core, G);
  const head = E("g"); rect(520, 304, 300, 206, "model", 12, head); txt(536, 332, "SOUND HEAD", "t-node", head, "start"); txt(536, 352, "writes the 10 codes of one frame", "t-sub", head, "start"); op(head, G);
  const hc = []; for (let k = 0; k < 10; k++) { const r = E("rect", { x: 536, y: 364 + k * 13.8, width: 110, height: 12.4, rx: 3, class: k ? "c1" : "c0", "fill-opacity": .2 }, head), tt = txt(591, 374.2 + k * 13.8, "", "t-code", head); hc.push([r, tt]); }
  txt(656, 374.5, "1: the sound of the words", "t-sm", head, "start").style.fill = "var(--pure)"; txt(656, 440, "9: the voice", "t-sm", head, "start").style.fill = "#B26B00"; txt(656, 457, "and the fine detail", "t-sm", head, "start").style.fill = "#B26B00";
  const dec = nodeBox(900, 330, 220, 110, "tool", "Decoder", ["the codec's decoder:", "codes back into sound"], null); op(dec, G);
  rect(840, 500, 410, 150, "ghostbox", 10);
  const wvG = E("g"); rect(840, 500, 410, 150, "card", 10, wvG); playGlyph(866, 526, 13, wvG); txt(1238, 531, v.clip.dur.toFixed(1) + " s", "t-sm", wvG, "end"); op(wvG, 0);
  const wv = waveform(858, 590, 376, 84, v.clip.peaks, 110, null);
  const hear = E("g"); E("path", { d: "M44 588 H56 L70 575 V619 L56 606 H44 Z", class: "icon" }, hear); E("path", { d: "M78 586 Q86 597 78 608 M85 578 Q98 597 85 616", class: "icon" }, hear); cap(40, 548, "WHAT YOU HEAR", "var(--sound)", hear); op(hear, G);
  const kl = FO(112, 572, 700, 100, "fo kline"); kl.style.fontSize = "30px"; kl.style.lineHeight = 1.4; const kSp = ex.words.map((x) => { const s = elH("span", null, x); kl.append(s, " "); return s; }); kl.style.opacity = G * 2;

  const planTxt = (i) => { const p = v.plan[i]; return "“" + bare(ex.words[i]) + "”: pitch " + (p[0] == null ? "–" : p[0]) + " · length " + p[1] + " · loud " + p[2]; };
  const wordOf = (f) => v.sched[Math.min(f, v.sched.length - 1)], ft = [], cellT = [], slow = Math.min(2, v.frames), SLOW = 3.0;
  let aRead, aHead, aFr, t1 = 0, tS = 1e9, dtF = .05, tEndF = 1e9;
  step("One frame", "Now the same core writes sound. For one frame it reads everything so far, the plan step of the current word is added, and the sound head writes 10 codes, one after another. The finished frame joins the sequence.", (t0) => {
    ghostIn(core, t0, .4); ghostIn(head, t0 + .2, .4); sb.frames.on(t0 + .8);
    aRead = arrow("M200,230 L200,328", t0 + .3, .4, "wire w-ink"); ghostIn(ghost(txt(188, 286, "reads everything so far", "t-sm", null, "end")), t0 + .3, .4);
    arrow("M600,230 L600,268 L330,268 L330,328", t0 + .4, .6, "wire w-reason"); ghostIn(ghost(txt(342, 260, "plus the current word's plan step", "t-sm", null, "start")), t0 + .4, .4);
    aHead = arrow("M400,395 L518,395", t0 + .6, .3, "wire w-ink"); ghostIn(ghost(txt(459, 386, "its state", "t-sm")), t0 + .6, .4);
    aFr = arrow("M720,304 L720,266 L1068,266 L1068,232", t0 + .8, .5, "wire w-sound"); ghostIn(ghost(txt(736, 258, "one finished frame: added, and fed back in", "t-sm", null, "start")), t0 + .8, .4);
    t1 = t0 + 1.4;
    for (let f = 0; f < slow; f++) {
      const tf = t1 + f * SLOW, wd = wordOf(f);
      packet(aRead, pill("everything so far", "grey"), tf, .5);
      packet(freePath(`M${P.x(wd)},${P.top + 20} L${P.x(wd)},246 L600,246 L600,268 L330,268 L330,328`), pill(planTxt(wd), "reason"), tf + .2, 1.2);
      packet(aHead, pill("state", "ink"), tf + 1.45, .4);
      cellT.push(Array.from({ length: 10 }, (_, k) => tf + 1.9 + (k ? .3 + k * .07 : 0)));
      packet(aFr, pill("frame " + (f + 1), "sound"), tf + 2.55, .45); ft[f] = tf + 2.95;
    }
    return t1 + slow * SLOW + .5;
  });
  step("Frame after frame", "The loop repeats: " + v.frames + " frames, " + num(v.frames * 10) + " codes. The orange ring on the plan shows the word whose step is being added. The model itself decides when to stop.", (t0) => {
    tS = t0 + .2; dtF = clamp(4.6 / Math.max(1, v.frames - slow), .02, .07);
    for (let f = slow; f < v.frames; f++) ft[f] = tS + (f - slow) * dtF;
    tEndF = tS + (v.frames - slow) * dtF;
    return tEndF + .8;
  });
  F.byTime(ft, (nn) => { fCount.textContent = nn ? nn + " frames · " + num(nn * 10) + " codes" : ""; });
  glow(520, 304, 300, 206, t1, tEndF, "var(--sound)");
  tw(0, 1e6, (p, T) => {       // the sound head's cells show the codes of the frame being written; the ring follows the current word
    let f = -1, lit = 10; const slowEnd = t1 + slow * SLOW;
    if (T >= t1 && T < slowEnd) { f = Math.min(slow - 1, Math.floor((T - t1) / SLOW)); lit = cellT[f].filter((x) => T >= x).length; }
    else if (T >= tS) f = Math.min(v.frames - 1, slow + Math.floor((T - tS) / dtF));
    else if (T >= slowEnd) f = slow - 1;
    hc.forEach(([r, tt], k) => { const on = f >= 0 && k < lit; r.setAttribute("fill-opacity", on ? 1 : .2); tt.textContent = on && v.codes ? v.codes[f][k] : ""; });
    const live = f >= 0 && T < tEndF + .1 && (T < slowEnd || T >= tS); op(P.ring, live ? 1 : 0); if (live) P.ring.setAttribute("x", P.x(wordOf(f)) - P.cw / 2 - 1);
  }, { ease: lin });
  step("The decoder", "A ready-made decoder, the other half of the codec, turns all the codes back into a waveform: " + v.clip.dur.toFixed(1) + " seconds of audio.", (t0) => {
    const a = arrow("M1180,230 L1180,385 L1122,385", t0, .5, "wire w-sound"); packet(a, pill(v.frames + " frames", "sound"), t0 + .1, .8);
    ghostIn(dec, t0 + .5, .4); sweep(900, 330, 220, 110, "var(--sound)", t0 + .9, .9);
    arrow("M1010,440 L1010,498", t0 + 1.8, .3, "wire w-sound"); fadeIn(wvG, t0 + 2.0, .4); tw(t0 + 2.1, .9, (p) => wv.reveal(p));
    return t0 + 3.4;
  });
  step("Listen", v.model + ", a fixed voice, one take. " + (w.emotion ? "The emotion was written in by us: " + w.emotion + "." : "Nothing was written in: its own labels were " + v.labels.emotion + ", " + v.labels.pace + ", " + v.labels.pitch + ".") + " Pick another emotion below to hear the same line again.", (t0) => {
    ghostIn(hear, t0, .4); tw(t0, .4, (p) => { kl.style.opacity = G * 2 + (1 - G * 2) * p; });
    const tSpeak = t0 + .7; cues.push({ t: tSpeak, dur: v.clip.dur, file: v.clip.file });
    tw(tSpeak, v.clip.dur, (p, T, raw) => { wv.played(raw >= 1 ? 0 : p); const s = T - tSpeak; v.timing.forEach((tm, i) => { kSp[i].className = !tm || raw <= 0 ? "" : s >= tm[1] ? "said" : s >= tm[0] ? "say" : ""; }); }, { ease: lin });
    return tSpeak + v.clip.dur + .6;
  });
}

// ------------------------------------------------------------------ the pages and the step player
const PAGES = [
  { id: "routes", group: "train", tab: "Two routes", title: "Two routes to a description", build: pageRoutes },
  { id: "route1", group: "train", tab: "Route 1: AI lines", title: "Route 1: lines written by AI", build: pageRoute1 },
  { id: "route2", group: "train", tab: "Route 2: recordings", title: "Route 2: real recordings", build: pageRoute2 },
  { id: "row", group: "train", tab: "The training row", title: "From one clip to one training row", build: pageRow },
  { id: "learn", group: "train", tab: "Learning", title: "How the model learns from a row", build: pageLearn },
  { id: "think", group: "infer", tab: "Thinking", title: "First it thinks", build: pageThink },
  { id: "speak", group: "infer", tab: "Speaking", title: "Then it speaks", build: pageSpeak },
];
const GROUP = { train: "Training", infer: "Inference" };
const audio = new Audio(); let activeCue = null;
let pg = 0, T = 0, cur = -1, playing = false, stopAt = 0, all = false, last = 0, speed = 1, stepEls = [], view = "pipe"; const seen = new Set();
function buildPage() {
  svg.textContent = ""; tweens = []; cues = []; PH = []; UID = 0; L = svg; tcur = 0;
  defs = E("defs");
  [["ah", "--wire"], ["ahk", "--ink"], ["ahg", "--reason"], ["ahy", "--you"], ["aho", "--sound"], ["aht", "--text"]].forEach(([id, c]) => { const m = E("marker", { id, viewBox: "0 0 10 10", refX: 8, refY: 5, markerWidth: 6.5, markerHeight: 6.5, orient: "auto-start-reverse" }, defs); E("path", { d: "M0 0L10 5L0 10z", fill: `var(${c})` }, m); });
  const hatch = E("pattern", { id: "hatch", width: 7, height: 7, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs); E("rect", { width: 7, height: 7, fill: "#fff" }, hatch); E("line", { x1: 0, y1: 0, x2: 0, y2: 7, stroke: "#B4B9C8", "stroke-width": 3 }, hatch);
  PAGES[pg].build(); L = svg; END = tcur;
}
function tabs() {
  const t = $("#tabs"); t.innerHTML = ""; let lastG = "";
  PAGES.forEach((p, i) => { if (p.group !== lastG) { t.append(elH("span", "tgroup", GROUP[p.group])); lastG = p.group; } const b = elH("button", "tab" + (view === "pipe" && i === pg ? " on" : seen.has(i) ? " seen" : "")); b.append(elH("span", "n", String(i + 1)), p.tab); b.onclick = () => openPage(i, false); t.append(b); });
  t.append(elH("span", "tgroup", "Hear it")); const b = elH("button", "tab" + (view === "listen" ? " on" : "")); b.append(elH("span", "n", String(PAGES.length + 1)), "Listen"); b.onclick = () => show("listen"); t.append(b);
}
function listSteps() {
  const list = $("#steplist"), p = PAGES[pg];
  $("#pageGroup").textContent = GROUP[p.group] + " · page " + (pg + 1) + " of " + (PAGES.length + 1); $("#pageGroup").className = "eyebrow " + p.group; $("#pageTitle").textContent = p.title;
  list.innerHTML = PH.map((s, i) => `<li><button class="step" data-i="${i}"><span class="n">${i + 1}</span><span class="t">${s.title}</span><span class="d">${s.desc}</span><span class="bar"></span></button></li>`).join("");
  stepEls = [...list.querySelectorAll(".step")]; stepEls.forEach((b) => { b.onclick = () => select(+b.dataset.i); });
  $("#emoBox").hidden = p.group !== "infer";
  const ep = $("#emoPick"); ep.innerHTML = "";
  D.flow[0].variants.forEach((v, i) => { const b = elH("button", i === I.v ? "on" : "", v.label); b.onclick = () => { I.v = i; openPage(pg, true, true); }; ep.append(b); });
  const sp = $("#speedPick"); sp.innerHTML = "";
  [0.5, 1, 2].forEach((s) => { const b = elH("button", s === speed ? "on" : "", s + "× speed"); b.onclick = () => { speed = s; [...sp.children].forEach((c, k) => c.classList.toggle("on", [0.5, 1, 2][k] === s)); }; sp.append(b); });
}
function update() {
  stepEls.forEach((b, i) => { b.classList.toggle("on", i === cur); b.classList.toggle("done", i < cur || (i === cur && !playing && T >= PH[i].t1 - .01)); b.setAttribute("aria-current", i === cur ? "step" : "false"); b.querySelector(".bar").style.transform = `scaleX(${i === cur ? clamp((T - PH[i].t0) / (PH[i].t1 - PH[i].t0)) : 0})`; });
  const lastStep = cur >= PH.length - 1;
  $("#prev").disabled = cur <= 0 && pg === 0;
  $("#next").innerHTML = cur < 0 ? "Start &rsaquo;" : lastStep ? (pg >= PAGES.length - 1 ? "Listen &rsaquo;" : "Next page &rsaquo;") : "Next &rsaquo;";
  $("#next").classList.toggle("go", (cur < 0 || lastStep) && !playing);
  $("#all").innerHTML = all && playing ? "&#10074;&#10074; Pause" : "&#9654; Play this page";
}
function stopAudio() { audio.pause(); activeCue = null; }
function select(i, keepAll) {
  const was = cur; cur = clamp(i, 0, PH.length - 1); all = !!keepAll; stopAudio();
  T = PH[cur].t0; stopAt = keepAll ? END : PH[cur].t1; playing = true; update();
  if (cur !== was) stepEls[cur].scrollIntoView({ block: "nearest" });
}
function openPage(i, play, playAll) {
  view = "pipe"; $("#pipe").hidden = false; $("#listen").hidden = true; stopTile();
  pg = clamp(i, 0, PAGES.length - 1); seen.add(pg); stopAudio(); buildPage(); listSteps(); tabs();
  T = 0; cur = -1; playing = false; all = false; update(); render(0);
  if (play) select(0, !!playAll);
}
function next() { if (cur < PH.length - 1) return select(cur + 1); if (pg < PAGES.length - 1) return openPage(pg + 1, true); show("listen"); }
function prev() { if (cur > 0) return select(cur - 1); if (pg > 0) { openPage(pg - 1, false); cur = PH.length - 1; T = END; update(); render(T); } }
function frame(now) {
  const dt = last ? Math.min(.25, (now - last) / 1000) : 0; last = now; AMB += dt;
  if (view === "pipe") {
    if (playing) {
      const cue = cues.find((c) => T >= c.t && T < c.t + c.dur);
      if (cue && activeCue === cue && !audio.paused) T = Math.max(T, cue.t + audio.currentTime);       // follow the audio while it plays
      else T += dt * (cue ? 1 : speed);
      const now2 = cues.find((c) => T >= c.t && T < c.t + c.dur);
      if (now2 && activeCue !== now2) { activeCue = now2; audio.src = now2.file; audio.currentTime = Math.max(0, T - now2.t); audio.play().catch(() => {}); }
      else if (!now2 && activeCue) stopAudio();
      if (all) { let k = 0; PH.forEach((s, i) => { if (T >= s.t0) k = i; }); if (k !== cur) { cur = k; stepEls[cur].scrollIntoView({ block: "nearest" }); } }
      if (T >= stopAt) { T = stopAt; playing = false; stopAudio(); }
      update();
    }
    render(T);
  }
  requestAnimationFrame(frame);
}
$("#prev").onclick = prev; $("#next").onclick = next;
$("#again").onclick = () => select(Math.max(cur, 0));
$("#all").onclick = () => { if (all && playing) { playing = false; stopAudio(); update(); return; } cur = Math.max(cur, 0); if (T >= END - .01) cur = 0; if (!(T > PH[cur].t0 && T < PH[cur].t1)) T = PH[cur].t0; stopAt = END; all = true; playing = true; update(); };

// ------------------------------------------------------------------ page 8: listen
const ROWS = [["pitch", "0–15"], ["length", "0–15"], ["loudness", "0–7"]], STEP_MAX = [15, 15, 7];
function planMatrix(plan, words) {
  const n = plan.length, g = elH("div", "plan" + (n > 16 ? " long" : "")); g.style.setProperty("--n", n); g.append(elH("span", "rl"));
  plan.forEach((_, i) => g.append(elH("span", "pw", words ? bare(words[i]) : String(i + 1))));
  ROWS.forEach(([name, range], r) => { const l = elH("span", "rl"); l.innerHTML = "<b>" + name + "</b> " + range; g.append(l);
    plan.forEach((p) => { const c = elH("span", "cell r" + r), bar = elH("i"); bar.style.height = (p[r] == null ? 0 : Math.round(100 * (p[r] + 1) / (STEP_MAX[r] + 1))) + "%"; c.append(bar, elH("b", null, p[r] == null ? "–" : String(p[r]))); g.append(c); }); });
  return g;
}
function chips(labels, youEmotion) { return [["emotion", labels.emotion, youEmotion], ["pace", labels.pace, false], ["pitch", labels.pitch, false]].map(([k, v, you]) => { const c = elH("span", "chip" + (you ? " you" : "")); c.append(elH("i", null, k), elH("b", null, v)); return c; }); }
function drawWave(cv, peaks, played, color) {
  const g = cv.getContext("2d"), W = cv.width, Hh = cv.height, bw = W / peaks.length; g.clearRect(0, 0, W, Hh);
  peaks.forEach((pk, i) => { const hh = Math.max(2, pk / 100 * Hh * 0.94); g.fillStyle = i / peaks.length < played ? color : "#B4B9C8"; g.fillRect(i * bw + bw * 0.15, (Hh - hh) / 2, bw * 0.7, hh); });
}
const LS = { audio: new Audio(), tile: null, sec: 0 }, TILES = [];
function drawTile(t) { const cv = t.cv, r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1; if (!r.width) return; cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); drawWave(cv, t.clip.peaks, LS.tile === t ? LS.audio.currentTime / t.clip.dur : 0, getComputedStyle(t.el).getPropertyValue("--c")); }
function stopTile() { LS.audio.pause(); const t = LS.tile; LS.tile = null; if (t) { t.el.classList.remove("playing"); drawTile(t); } }
function playTile(t, at) {
  if (LS.tile === t && at == null) return stopTile();
  stopTile(); LS.tile = t; t.el.classList.add("playing"); LS.audio.src = t.clip.file; LS.audio.currentTime = at || 0;
  const tickT = () => { if (LS.tile !== t) return; drawTile(t); if (LS.audio.ended) return stopTile(); setTimeout(tickT, 33); };
  LS.audio.play().then(tickT, stopTile);
}
function tile(clip, o = {}) {
  const e = elH("div", "tile k-" + (o.kind || clip.kind || "com")), t = { el: e, clip, cv: elH("canvas") };
  const pb = elH("button", "pb"); pb.setAttribute("aria-label", "Play " + (o.label || clip.label)); pb.onclick = () => playTile(t);
  const meta = elH("div", "meta"); meta.append(elH("b", null, o.label || clip.label)); if (o.sub || clip.sub) meta.append(elH("span", null, o.sub || clip.sub));
  e.append(pb, meta, elH("span", "dur", clip.dur.toFixed(1) + " s"), t.cv);
  t.cv.onclick = (ev) => { const r = t.cv.getBoundingClientRect(); playTile(t, clamp((ev.clientX - r.left) / r.width, 0, 0.98) * clip.dur); };
  if (o.wrote && clip.reason) { const wr = elH("div", "wrote"); wr.append(...chips(clip.reason.labels, clip.wrote > 0)); e.append(wr); }
  if (clip.reason && o.reasonInto) {
    const b = elH("button", "why", "its reasoning");
    b.onclick = () => {
      const box = o.reasonInto, open = b.classList.contains("on");
      box.parentElement.querySelectorAll(".why.on").forEach((x) => x.classList.remove("on")); box.innerHTML = ""; box.hidden = open; if (open) return;
      b.classList.add("on");
      const Rz = clip.reason, h4 = elH("h4", null, "The reasoning this model wrote before speaking "); h4.append(elH("small", null, (o.who || clip.label) + (clip.wrote ? " · purple = written in by us" : "")));
      const d = elH("div", "rdesc"); if (clip.wrote) d.append(elH("span", "you", Rz.desc.slice(0, clip.wrote)), Rz.desc.slice(clip.wrote)); else d.textContent = Rz.desc;
      const l = elH("div", "rchips"); l.append(...chips(Rz.labels, clip.wrote > 0));
      box.append(h4, d, l, planMatrix(Rz.plan, Rz.words));
    };
    e.append(b);
  }
  TILES.push(t); return e;
}
function renderListen() {
  stopTile(); TILES.length = 0;
  const pick = $("#secPick"); pick.innerHTML = "";
  D.listen.forEach((s, i) => { const b = elH("button", i === LS.sec ? "on" : "", s.title); b.onclick = () => { LS.sec = i; renderListen(); }; pick.append(b); });
  const S = D.listen[LS.sec], body = $("#secBody"); body.innerHTML = ""; body.scrollTop = 0;
  const hd = elH("div", "sechead"); hd.append(elH("h2", null, S.title), elH("p", null, S.about)); body.append(hd);
  const quote = (text, where) => { const qq = elH("div", "quote"); if (where) qq.append(elH("small", null, where)); qq.append(text); return qq; };
  const reasonBox = () => { const b = elH("div", "reason"); b.hidden = true; return b; };
  if (S.id === "commercial") S.rows.forEach((row) => { const card = elH("div", "rowcard"), tiles = elH("div", "tiles"), box = reasonBox(); tiles.style.setProperty("--n", row.clips.length); row.clips.forEach((c) => tiles.append(tile(c, { reasonInto: box, who: "Ours, " + (c.sub || "") }))); card.append(quote(row.text), tiles, box); body.append(card); });
  if (S.id === "levels" || S.id === "steer") {
    const card = elH("div", "rowcard"), m = elH("div", "matrix"), box = reasonBox(); m.style.setProperty("--n", S.cols.length); m.append(elH("span")); S.cols.forEach((c) => m.append(elH("span", "ch", c)));
    S.rows.forEach((row) => {
      const rh = elH("div", "rh" + (S.id === "steer" && row.id !== "none" ? " you" : ""));
      if (S.id === "levels") { const dot = elH("i"); dot.style.background = css("--" + row.arm); rh.append(dot, row.name); }
      else { const wd = elH("div"); wd.append(row.id === "none" ? "Nothing written in" : "We write: " + row.name, elH("small", null, row.id === "none" ? "the model decides" : "the model writes the rest")); rh.append(wd); }
      m.append(rh);
      row.clips.forEach((c) => m.append(tile(c, { kind: S.id === "levels" ? row.arm : row.id === "none" ? "tfm" : "you", reasonInto: box, wrote: S.id === "steer", who: S.id === "levels" ? row.name + ", full reasoning" : "Transformer, full reasoning" })));
    });
    card.append(quote(S.text), m, box); body.append(card);
  }
  if (S.id === "same") S.rows.forEach((row) => {
    const card = elH("div", "rowcard"), tiles = elH("div", "tiles"), box = reasonBox(); tiles.style.setProperty("--n", 3);
    row.clips.forEach((c) => tiles.append(tile(c, { reasonInto: box, who: c.label + ", full reasoning" }))); card.append(quote(row.text, row.where), tiles, box);
    if (row.others.length) { const det = elH("details", "others"), ot = elH("div", "tiles"); ot.style.setProperty("--n", Math.min(4, row.others.length)); det.append(elH("summary", null, "Open systems on this line (" + row.others.length + ")")); row.others.forEach((c) => ot.append(tile(c))); det.append(ot); det.addEventListener("toggle", () => TILES.forEach(drawTile)); card.append(det); }
    body.append(card);
  });
  if (S.foot) body.append(elH("div", "foot2", S.foot));
  requestAnimationFrame(() => TILES.forEach(drawTile));
}

// ------------------------------------------------------------------ views, keys, start
function show(v) {
  if (v !== "listen") return openPage(pg, false);
  view = "listen"; playing = false; stopAudio(); $("#pipe").hidden = true; $("#listen").hidden = false; tabs(); renderListen();
}
document.addEventListener("keydown", (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const NP = PAGES.length + 1;                     // the board pages, then Listen
  if (/^[1-9]$/.test(e.key) && +e.key <= NP) return +e.key === NP ? show("listen") : openPage(+e.key - 1, false);
  if (view !== "pipe") return;
  if (e.key === "ArrowRight" || e.key === "ArrowDown" || e.key === "PageDown") { e.preventDefault(); next(); }
  else if (e.key === "ArrowLeft" || e.key === "ArrowUp" || e.key === "PageUp") { e.preventDefault(); prev(); }
  else if (e.key === " " && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); select(Math.max(cur, 0)); }
});
window.addEventListener("resize", () => { if (view === "listen") TILES.forEach(drawTile); });
window.__seek = (t) => { T = t; playing = false; stopAudio(); let k = -1; PH.forEach((s, i) => { if (T >= s.t0) k = i; }); cur = k; render(T); update(); };
window.__demo = { get PH() { return PH; }, get END() { return END; }, get T() { return T; }, get page() { return pg; }, get tweens() { return tweens.length; }, select, openPage, show };
const start = PAGES.findIndex((p) => "#" + p.id === location.hash);
if (location.hash === "#listen") { buildPage(); listSteps(); show("listen"); } else openPage(start < 0 ? 0 : start, false);
requestAnimationFrame(frame);
})();
