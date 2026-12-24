"use strict";
const { EX, DAYS, LIGHT, WARM, COOL, WARMTEXT, HEAVY } = DATA;
const KEY = "gym30", $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const kg = v => String(Math.round(v * 100) / 100).replace(".", ",");
const num = s => parseFloat(String(s).replace(",", "."));
const iso = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
const nice = d => d.slice(8) + "." + d.slice(5, 7);
const daysAgo = n => { const t = new Date(); t.setDate(t.getDate() - n); return iso(t); };

// ---------- данные: всё лежит в телефоне ----------
const EMPTY = { start: null, next_day: 1, log: {}, sessions: [], weights: [], skips: [], notes: [], coach: {}, dirty: {}, extra: null, W: null, T: null };
let S = { ...EMPTY };
try { S = { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch (e) { console.error(e); }
let tab = "today", open = null, form = null, page = null, mini = false, pick = null, result = null, lastTap = 0;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast("Не удалось сохранить: в телефоне нет места"); }
}
const touch = d => { S.dirty[d] = 1; };

// ---------- логика тренировки (та же, что в боте) ----------
const dayBy = n => [...DAYS, LIGHT].find(d => d.n === n);
const week = () => S.start ? Math.max(1, Math.floor((new Date(iso()) - new Date(S.start)) / 6048e5) + 1) : 1;
const plan = n => dayBy(n).ex.filter(e => e !== "rdl" || week() >= 3);
const moved = n => (S.extra || []).filter(x => x.n === n).map(x => x.e).filter(e => !plan(n).includes(e));
const exs = n => [...plan(n), ...moved(n)];
// Не успел сделать: упражнения переходят на две следующие тренировки, поровну и туда, где эта мышца занята меньше. Переносим один раз
function carry(n, d) {
  if (n === LIGHT.n) return [];
  const left = plan(n).filter(e => !setsOf(e, d).length && !skipped(e, d)), ds = [1, 2].map(k => (n - 1 + k) % DAYS.length + 1), cap = Math.ceil(left.length / 2);
  S.extra = (S.extra || []).filter(x => x.n !== n);
  const load = (e, k) => plan(k).filter(o => EX[o].prim.some(m => EX[e].prim.includes(m))).length, gap = e => Math.abs(load(e, ds[0]) - load(e, ds[1]));
  return left.sort((a, b) => gap(b) - gap(a)).flatMap(e => {
    const to = [...ds].sort((a, b) => load(e, a) - load(e, b)).find(k => !plan(k).includes(e) && moved(k).length < cap); if (!to) return [];
    S.extra = S.extra.filter(x => x.e !== e); S.extra.push({ e, n: to }); return [{ e, n: to }];
  });
}
const setsOf = (e, d) => (S.log[e] || []).filter(r => r.d === d);
const skipped = (e, d) => S.skips.some(s => s.d === d && s.e === e);
const done = e => setsOf(e, S.W.d).length >= EX[e].n || skipped(e, S.W.d);
const nextEx = () => exs(S.W.n).find(e => !done(e)) || null;
const best = rows => rows.reduce((a, b) => b.w > a.w || (b.w === a.w && b.r > a.r) ? b : a);
function last(e, before) {
  const rows = (S.log[e] || []).filter(r => r.d < before);
  if (!rows.length) return null;
  const d = rows.reduce((m, r) => r.d > m ? r.d : m, "");
  return best(rows.filter(r => r.d === d));
}
function coach(e, d) {
  const n = S.coach[e];
  return !n || (n.from || "") > d || (S.log[e] || []).some(r => r.d >= (n.from || "") && r.d < d) ? null : n;
}
function target(e, d) {
  const x = EX[e], today = setsOf(e, d), n = coach(e, d), lr = last(e, d);
  let w, r = n && n.r || (lr ? (x.hi && lr.w && lr.r >= x.hi ? x.lo : Math.min(x.hi || 99, lr.r + 1)) : x.lo);
  if (today.length) {
    const t = today[today.length - 1]; w = t.w;
    if (t.w && x.hi && t.r >= x.hi) w = t.w + 2.5;
    else if (t.w && x.hi && t.r < x.hi - 4) w = Math.max(0, t.w - 2.5);
  } else if (n && n.w != null) w = n.w;
  else if (lr) w = lr.w && x.hi && lr.r >= x.hi ? lr.w + 2.5 : lr.w;
  else w = x.w0;
  if (x.timed) { w = 0; r = n && n.r || (week() === 1 ? x.lo : x.hi); }
  return { w, r };
}
const show = (e, s) => EX[e].timed ? s.r + " с" : (s.w ? kg(s.w) + "×" : "") + s.r;

function startDay(n) {
  S.start = S.start || iso(); S.W = { n, d: iso(), t0: Date.now() }; S.T = null; open = nextEx() || exs(n)[0]; form = null; mini = false; page = null; save(); render(); scrollTo(0, 0); wake();
}
const okSet = (e, w, r) => w >= 0 && w <= 400 && Number.isInteger(r) && r >= 1 && r <= (EX[e].timed ? 600 : 100);
function addSet(e, w, r) {
  if (!okSet(e, w, r)) { toast("Проверь вес и повторы"); return; }
  const was = done(e);
  (S.log[e] = S.log[e] || []).push({ d: S.W.d, w, r }); touch(S.W.d); form = null;
  if (done(e) && !was) {
    const nx = nextEx();
    if (nx) { open = nx; startTimer(120, "Дальше новое упражнение"); } else S.T = null;
  } else startTimer(HEAVY.includes(e) ? 120 : 75, "Отдых");
  save(); render(); scrollTo(0, 0);
}
function rowsAt(e, i) { let k = -1; return (S.log[e] || []).findIndex(r => r.d === S.W.d && ++k === i); }
function editSet(e, i, w, r) {
  if (!okSet(e, w, r)) { toast("Проверь вес и повторы"); return; }
  S.log[e][rowsAt(e, i)] = { d: S.W.d, w, r }; touch(S.W.d); form = null; save(); render(); toast("Подход исправлен");
}
function dropSet(e, i) {
  const at = rowsAt(e, i); if (at < 0) return;
  S.log[e].splice(at, 1); S.T = null; form = null; touch(S.W.d); save(); render(); toast("Подход удалён");
}
function finish() {
  const { n, d, t0 } = S.W, list = exs(n).filter(e => setsOf(e, d).length);
  let went = [];
  if (list.length) {
    went = carry(n, d);
    if (!S.sessions.some(s => s.d === d && s.day === n)) S.sessions.push({ d, day: n });
    if (n !== LIGHT.n) S.next_day = n % DAYS.length + 1;
    touch(d);
    result = { n, d, went, sets: list.reduce((a, e) => a + setsOf(e, d).length, 0), min: t0 && d === iso() ? Math.round((Date.now() - t0) / 6e4) : 0,
      up: list.filter(e => { const p = last(e, d), b = best(setsOf(e, d)); return p && (b.w > p.w || (b.w === p.w && b.r > p.r)); }) };
  } else toast("Тренировка отменена");
  S.W = S.T = open = form = page = pick = null; mini = false; tab = "today"; save(); render(); scrollTo(0, 0);
}

// ---------- таймер: считает по часам, поэтому не сбивается, если телефон уснул ----------
let audio, lock;
function startTimer(sec, label, kind = "rest", e = null) { S.T = { end: Date.now() + sec * 1000, sec, label, kind, e }; save(); drawTimer(); }
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
function drawTimer() {
  const T = S.T, box = $("#timer");
  if (T) {
    const left = Math.ceil((T.end - Date.now()) / 1000);
    if (left <= 0 && T.kind === "work") { const late = Date.now() - T.end; S.T = null; save(); if (late < 5000) beep(); if (S.W) addSet(T.e, 0, T.sec); return; }
    if (left <= 0 && !T.rung) { T.rung = 1; save(); if (left > -5) beep(); }
    if (left < -600) { S.T = null; save(); render(); return; }
    if (box) {
      const up = left <= 0;
      $("#t").textContent = up ? "Пора" : clock(left); $("#tl").textContent = up ? "Начинай подход" : T.label;
      $("#tb").style.transform = `scaleX(${up ? 1 : Math.min(1, left / T.sec)})`; box.classList.toggle("up", up);
      const p = $("#tplus"); if (p) p.hidden = up; $("#tstop").textContent = T.kind === "work" ? "Отмена" : up ? "Ок" : "Готов";
    }
  }
}
function beep() {
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  if (!audio) return;
  for (const t of [0, .25, .5]) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 880; g.gain.value = .25; o.connect(g).connect(audio.destination);
    o.start(audio.currentTime + t); o.stop(audio.currentTime + t + .15);
  }
}
async function wake() {   // экран не гаснет, пока идёт тренировка
  try { if (S.W && navigator.wakeLock && document.visibilityState === "visible") lock = await navigator.wakeLock.request("screen"); } catch (e) { /* режим экономии */ }
}

// ---------- отчёт для Claude ----------
function pack(d) {
  const log = {}; for (const e in S.log) { const r = setsOf(e, d); if (r.length) log[e] = r.map(x => [x.w, x.r]); }
  const ses = S.sessions.filter(s => s.d === d).map(s => s.day), bw = S.weights.filter(w => w.d === d).pop();
  return { d, ses, log, skips: S.skips.filter(s => s.d === d).map(s => s.e), notes: S.notes.filter(n => n.d === d).map(n => [n.e, n.t]), bw: bw ? bw.v : null, next: S.next_day };
}
// Отчёт обычным текстом. Бот читает его в report_text.py: менять формат только вместе с ним
const dmy = d => d.split("-").reverse().join("."), one = x => x.replace(/\s+/g, " ").trim();
function dayText(d) {
  const p = pack(d), out = [`🏋️ 30 MASS, ${dmy(d)}`];
  for (const n of p.ses) out.push(n === LIGHT.n ? "Лёгкий день" : name(dayBy(n)));
  out.push(""); let k = 0;
  for (const e in p.log) { k += p.log[e].length; out.push(EX[e].name + ": " + p.log[e].map(([w, r]) => (w ? kg(w) + "×" : "") + r + (EX[e].timed ? " с" : "")).join(", ")); }
  if (p.skips.length) out.push("Не делал: " + p.skips.map(e => EX[e].name).join("; "));
  if (p.bw) out.push(`Вес тела: ${kg(p.bw)} кг`);
  for (const [e, t] of p.notes) if (one(t)) out.push(e ? `Заметка [${EX[e].name}]: ${one(t)}` : `Заметка: ${one(t)}`);
  if (p.ses.length) out.push(`Дальше: ${name(dayBy(p.next))}`);
  out.push(`Всего подходов: ${k}`); return out.join("\n");
}
const reportText = dates => dates.map(dayText).join("\n\n");
const allDates = () => [...new Set([...Object.values(S.log).flat().map(r => r.d), ...S.weights.map(w => w.d), ...S.notes.map(n => n.d), ...S.skips.map(s => s.d)])].sort();
const reportDates = week => { const own = Object.keys(S.dirty).sort(), all = allDates(); return week ? all.filter(d => d >= daysAgo(7)) : own.length ? own : all.slice(-1); };
async function sendReport(week, share) {
  const dates = reportDates(week); if (!dates.length) { toast("Пока отправлять нечего"); return; }
  const part = dates.slice(); while (part.length > 1 && reportText(part).length > 3900) part.pop();   // лимит Telegram: 4096 знаков
  const text = reportText(part), left = dates.length - part.length;
  if (text.length > 4000) { toast("Отчёт слишком длинный: сократи заметки за этот день"); return; }
  try { if (share && navigator.share) await navigator.share({ text }); else await navigator.clipboard.writeText(text); }
  catch (e) { if (e.name !== "AbortError") sheet(`<h2>Скопируй вручную</h2><textarea rows="9" readonly aria-label="Отчёт">${esc(text)}</textarea><button class="full" data-a="close">Закрыть</button>`, true); return; }
  part.forEach(d => delete S.dirty[d]); save(); render();
  if (!share) sheet(`<h2>Отчёт скопирован</h2><p class="dim">Открой чат с ботом, вставь и отправь.${left ? ` Дней много, осталось ещё ${left}: потом скопируй ещё раз.` : ""}</p><button class="go" data-a="tg">Открыть Telegram</button><button class="plain" data-a="close">Закрыть</button>`);
}
// Веса от Claude текстом: «Жим лёжа: 55×8. Пояснение»
function readWeights(text) {
  const h = /Веса для 30 MASS, (\d\d)\.(\d\d)\.(\d{4})/.exec(text), n = /Всего упражнений: (\d+)/.exec(text), keys = Object.fromEntries(Object.keys(EX).map(e => [EX[e].name, e])), out = {};
  for (const l of text.split("\n")) {
    const i = l.indexOf(": "), e = keys[l.slice(0, i).trim()], m = /^(?:(\d+(?:,\d+)?) кг|(?:(\d+(?:,\d+)?)×)?(\d+))(?:\. (.*))?$/.exec(l.slice(i + 2).trim()); if (!e || !m) continue;
    const w = m[1] || m[2]; out[e] = { w: w ? Number(w.replace(",", ".")) : EX[e].own ? 0 : null, r: m[3] ? Number(m[3]) : null, note: m[4] || "", from: `${h[3]}-${h[2]}-${h[1]}` };
  }
  return n && Number(n[1]) === Object.keys(out).length ? out : null;
}

// ---------- загрузка: перенос из бота, копия, веса от Claude ----------
const isDate = d => /^\d{4}-\d\d-\d\d$/.test(d), arr = v => Array.isArray(v) ? v : [];
const goodSet = r => r && isDate(r.d) && r.w >= 0 && r.w <= 400 && r.r >= 1 && r.r <= 600;
function cleanCoach(c) {
  const out = {};
  for (const e in c || {}) if (EX[e] && typeof c[e] === "object" && c[e]) {
    const { w, r, note, from } = c[e];
    if ((w == null || (w >= 0 && w <= 400)) && (r == null || (r >= 1 && r <= 600))) out[e] = { w, r, note: String(note || "").slice(0, 300), from: isDate(from) ? from : "" };
  }
  return out;
}
// Ролики Кегеля не лежат на открытой странице: Ринат загружает их файлом, они живут только в памяти телефона
let clips = [];
async function saveClips(j) {
  let l;
  try {
    l = arr(j.items).slice(0, 12).map((x, i) => { const s = atob(x.v), b = new Uint8Array(s.length); for (let k = 0; k < s.length; k++) b[k] = s.charCodeAt(k); if (b.length < 1000) throw 0; return { t: String(x.t), p: String(x.p), u: `media/my-${i + 1}.mp4`, b }; });
    if (!l.length) throw 0;
  } catch (e) { say("Файл с видео повреждён", "Скачай gym-kegel.json из чата с ботом ещё раз, до конца: он весит 8 МБ."); return; }
  try {   // каждый ролик отдельно: один большой кусок Safari теряет
    const c = await caches.open("my-kegel"); for (const x of l) await c.put(x.u, new Response(new Blob([x.b], { type: "video/mp4" }), { headers: { "Content-Type": "video/mp4" } }));
    clips = l.map(({ t, p, u }) => ({ t, p, u })); await c.put("media/my.json", new Response(JSON.stringify(clips)));
    for (const x of l) { const r = await c.match(x.u); if (!r || (await r.blob()).size !== x.b.length) throw Error("ролик не записался"); }
  } catch (e) { say("Видео не сохранились", "Проверь, есть ли место на телефоне. Причина: " + e.message); return; }
  tab = "kegel"; page = result = null; mini = true; render(); const k = $(".kset"); if (k) k.scrollIntoView(); toast("Видео сохранены в телефоне");
}
async function readClips() {
  try { const r = await (await caches.open("my-kegel")).match("media/my.json"); if (r) { clips = await r.json(); if (tab === "kegel" && !K) render(); } } catch (e) { /* роликов ещё нет */ }
}
// GYMS: все записи одним сообщением Telegram, даты сжаты до ГГММДД
function unpack(o) {
  const D = x => `20${x.slice(0, 2)}-${x.slice(2, 4)}-${x.slice(4)}`, log = {}, coach = {};
  for (const e in o.L) log[e] = Object.entries(o.L[e]).sort().flatMap(([d, l]) => l.map(([w, r]) => ({ d: D(d), w, r })));
  for (const e in o.C) { const [w, r, note, from] = o.C[e]; coach[e] = { w, r, note, from: D(from) }; }
  return { gymStart: 1, start: D(o.s), next_day: o.n, log, coach, sessions: o.S.map(([d, day]) => ({ d: D(d), day })), weights: o.B.map(([d, v]) => ({ d: D(d), v })) };
}
function load(text, sure) {
  const q = /GYMS\s*(\{[\s\S]*\})/.exec(text);
  if (q) { let o; try { o = JSON.stringify(unpack(JSON.parse(q[1]))); } catch (e) { say("Сообщение не подошло", "Скопируй в чате с ботом сообщение GYMS целиком."); return; } load(o); return; }
  if (/Веса для 30 MASS/.test(text)) {
    const c = readWeights(text.replace(/\r/g, "")); if (!c) { say("Вставилось не целиком", "Нажми в чате с ботом на сообщение с весами ещё раз и вставь снова."); return; }
    S.coach = { ...S.coach, ...cleanCoach(c) }; save(); render(); toast("Новые веса загружены: " + Object.keys(c).length); return;
  }
  const m = /GYMW\s*(\{[\s\S]*\})/.exec(text);
  let j; try { j = JSON.parse(m ? m[1] : text); } catch (e) { say("Файл не подошёл", "Нужен файл gym-start.json или gym-kegel.json из чата с ботом."); return; }
  if (m) { const c = cleanCoach(j); S.coach = { ...S.coach, ...c }; save(); render(); toast("Новые веса загружены: " + Object.keys(c).length); return; }
  if (j && j.gymKegel) { saveClips(j); return; }
  if (!j || !j.gymStart) { say("Файл не подошёл", "Нужен файл gym-start.json или gym-kegel.json из чата с ботом."); return; }
  if (Object.keys(S.log).length && !sure) { ask("Заменить записи?", "В приложении уже есть тренировки. Их заменят данные из файла.", "Заменить", () => load(text, true)); return; }
  const log = {}; for (const e in j.log || {}) if (EX[e]) log[e] = arr(j.log[e]).filter(goodSet).map(({ d, w, r }) => ({ d, w, r }));
  const day = n => !!dayBy(n);
  S = { ...EMPTY, dirty: {}, log, start: isDate(j.start) ? j.start : iso(), next_day: DAYS.some(d => d.n === j.next_day) ? j.next_day : 1, coach: cleanCoach(j.coach),
    sessions: arr(j.sessions).filter(s => isDate(s.d) && day(s.day)), weights: arr(j.weights).filter(w => isDate(w.d) && w.v > 30 && w.v < 250),
    extra: arr(j.extra).filter(x => x && EX[x.e] && DAYS.some(z => z.n === x.n)).map(({ e, n }) => ({ e, n })),
    skips: arr(j.skips).filter(s => isDate(s.d) && EX[s.e]), notes: arr(j.notes).filter(n => isDate(n.d)).map(n => ({ d: n.d, e: EX[n.e] ? n.e : null, t: String(n.t).slice(0, 500) })) };
  save(); tab = "today"; page = result = pick = open = form = null; render(); scrollTo(0, 0); toast("Готово, твои тренировки на месте");
}
async function backup() {
  const { W, T, dirty, ...d } = S, f = new File([JSON.stringify({ gymStart: 1, ...d })], `30mass-${iso()}.json`, { type: "application/json" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f] });
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  } catch (e) { if (e.name !== "AbortError") toast("Не получилось сохранить копию"); }
}

// ---------- экраны ----------
const I = { today: "M4 9v6M7 6v12M17 6v12M20 9v6M7 12h10", progress: "M4 19V11M10 19V5M16 19v-6M21 19H3", kegel: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6", more: "M12 15V3M8 7l4-4 4 4M5 12v7h14v-7",
  back: "M15 5l-7 7 7 7", list: "M4 6h16M4 12h16M4 18h16", dots: "M5 12h.01M12 12h.01M19 12h.01", ok: "M5 12.5l4.5 4.5L19 7.5", go: "M9 5l7 7-7 7" };
const ic = (k, w = 24) => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${k === "dots" ? 3.4 : 2.1}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${I[k]}"/></svg>`;
let tt; function toast(t) { const b = $("#toast"); if (b.showPopover) { try { b.hidePopover(); } catch (e) { /* не был открыт */ } b.showPopover(); } b.textContent = t; b.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => b.classList.remove("on"), 2600); }
const vid = (e, c = "") => `<video class="${c}" src="media/${e}.mp4" autoplay loop muted playsinline aria-label="Как делать: ${esc(EX[e].name)}"></video>`;
const thumb = e => `<img class="th" src="media/${e}.jpg" alt="" width="64" height="48">`;
const cues = e => `<ul class="cues">${EX[e].cues.map(c => `<li>${esc(c)}</li>`).join("")}</ul>`;
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 > 20) ? b : c;
const nSets = n => `${n} ${plural(n, "подход", "подхода", "подходов")}`;
const repsWord = x => x.timed ? x.reps.replace(/\s*с(?=\s|$)/, " секунд") : /отказа/.test(x.reps) ? x.reps : x.reps.replace(/^(\d+(?:–\d+)?)/, "$1 повторов");
const planWord = x => `${nSets(x.n)} ${/отказа/.test(x.reps) ? "" : "по "}${repsWord(x)}`;
const wWord = (e, w) => w ? (EX[e].db ? "2 × " : "") + kg(w) + " кг" : "свой вес";
const parts = d => { const [a, b] = d.title.split(": "); return [a, b ? b[0].toUpperCase() + b.slice(1) : ""]; };
const name = d => d === LIGHT ? "Лёгкий день" : `День ${d.n}. ${parts(d)[0]}`;
const big = d => d === LIGHT ? "Лёгкий" : parts(d)[0].split(" ")[0];
const tech = e => `${cues(e)}${EX[e].feel ? `<p><b class="ok">Должно работать</b><br>${esc(EX[e].feel)}</p>` : ""}${EX[e].mist ? `<p><b class="bad">Частая ошибка</b><br>${esc(EX[e].mist)}</p>` : ""}`;

function weekStrip() {
  const t = new Date(), mon = new Date(t); mon.setDate(t.getDate() - (t.getDay() + 6) % 7);
  return `<ol class="week" aria-label="Тренировки на этой неделе">${["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((n, i) => {
    const d = new Date(mon); d.setDate(mon.getDate() + i); const k = iso(d), y = S.sessions.some(s => s.d === k);
    return `<li class="${y ? "y" : ""}${k === iso() ? " t" : ""}"><span>${n}</span><i>${y ? ic("ok", 18) : d.getDate()}</i>${y ? '<em class="sr">тренировка была</em>' : ""}</li>`; }).join("")}</ol>`;
}
function vHome() {
  if (result) return vResult();
  const empty = !Object.keys(S.log).length, idle = S.W && !exs(S.W.n).some(e => setsOf(e, S.W.d).length), d = dayBy(S.W ? S.W.n : pick || S.next_day), list = exs(d.n), sets = list.reduce((a, e) => a + EX[e].n, 0), dirty = Object.keys(S.dirty).sort();
  const date = new Date().toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" });
  return `<header class="hero"><p class="tag">${esc(date[0].toUpperCase() + date.slice(1))}</p><h1 aria-label="${esc(name(d))}"><span class="giant" style="--n:${big(d).length}">${esc(big(d))}</span></h1><p class="dim">${d === LIGHT ? "" : `День ${d.n}. `}${esc(parts(d)[1])}</p></header>
  ${weekStrip()}
  ${S.W ? `<button class="go" data-a="resume">Продолжить тренировку</button><button class="plain" data-a="finish">${idle ? "Отменить и выбрать другой день" : "Закончить" + (S.W.d !== iso() ? " тренировку от " + nice(S.W.d) : "")}</button>`
    : `<button class="go" data-a="start" data-v="${d.n}">Начать тренировку</button><p class="dim mid">${list.length} ${plural(list.length, "упражнение", "упражнения", "упражнений")}, ${nSets(sets)}, около ${sets * 3} минут</p>`}
  ${empty ? `<section class="note"><b>Перенеси свои тренировки</b><p>Скопируй в чате с ботом сообщение, которое начинается с GYMS, и вставь сюда.</p><button data-a="clip">Вставить скопированное</button></section>` : ""}
  ${dirty.length && !S.W ? `<section class="note"><b>Отчёт не отправлен</b><p>${dirty.map(nice).join(", ")}. Скопируй и вставь в чат с ботом.</p><button data-a="send">Скопировать отчёт</button></section>` : ""}
  ${S.W ? "" : `<div class="seg" role="group" aria-label="Выбор дня">${[...DAYS, LIGHT].map(z => `<button data-a="pick" data-v="${z.n}" aria-pressed="${z === d}">${z === LIGHT ? "Лёгкий" : esc(parts(z)[0].split(" ")[0])}</button>`).join("")}</div>`}
  <ul class="list">${list.map(e => { const t = target(e, S.W ? S.W.d : iso()), x = EX[e]; return `<li><button data-a="look" data-v="${e}">${thumb(e)}<span><b>${esc(x.name)}</b><small>${x.timed ? t.r + " секунд" : wWord(e, t.w)}, ${nSets(x.n)}${moved(d.n).includes(e) ? '<br><b class="ok">С прошлой тренировки</b>' : ""}</small></span>${ic("go", 18)}</button></li>`; }).join("")}</ul>`;
}
const wentText = l => [...new Set(l.map(x => x.n))].map(n => `${name(dayBy(n))}: ${l.filter(x => x.n === n).map(x => EX[x.e].name).join(", ")}`);
function vResult() {
  const R = result;
  return `<header class="hero"><p class="tag">${esc(name(dayBy(R.n)))}</p><h1>Тренировка записана</h1></header>
  <div class="nums"><p><b>${R.sets}</b>${plural(R.sets, "подход", "подхода", "подходов")}</p>${R.min ? `<p><b>${R.min}</b>${plural(R.min, "минута", "минуты", "минут")}</p>` : ""}<p><b>${R.up.length}</b>${plural(R.up.length, "улучшение", "улучшения", "улучшений")}</p></div>
  <button class="go" data-a="send">Скопировать отчёт</button><p class="dim mid">Вставь его в чат с ботом</p><button class="plain" data-a="home">На главную</button>
  ${R.went.length ? `<section class="note"><b>Не успел, перенёс дальше</b>${wentText(R.went).map(t => `<p>${esc(t)}</p>`).join("")}</section>` : ""}
  ${R.up.length ? `<h2>Стало лучше</h2><ul class="list">${R.up.map(e => `<li><button data-a="look" data-v="${e}">${thumb(e)}<span><b>${esc(EX[e].name)}</b><small>${show(e, last(e, R.d))} → <b class="ok">${show(e, best(setsOf(e, R.d)))}</b></small></span>${ic("go", 18)}</button></li>`).join("")}</ul>` : ""}
  <p>Поешь с белком в ближайшие 1–2 часа и выпей креатин, если ещё не пил.</p>`;
}
function vWork() {
  const e = open, x = EX[e], d = S.W.d, sets = setsOf(e, d), k = sets.length, n = coach(e, d), lr = last(e, d), fin = done(e), all = exs(S.W.n), over = !nextEx();
  if (!form || form.e !== e) { const t = target(e, d); form = { e, w: t.w, r: t.r, edit: null }; }
  const ed = form.edit, T = S.T, busy = T && T.kind === "work";
  const chips = Array.from({ length: Math.max(x.n, k) }, (_, i) => i < k
    ? `<button class="done" data-a="chip" data-v="${i}" aria-pressed="${ed === i}" aria-label="Подход ${i + 1}: ${show(e, sets[i])}. Исправить">${show(e, sets[i])}</button>`
    : `<span class="${i === k && !fin ? "now" : ""}">${i + 1}</span>`).join("");
  const step = (key, label, val, dn, up) => `<div class="step"><button data-a="${key}" data-v="${dn}" aria-label="${label}: меньше">−</button><button class="val" data-a="pad" data-v="${key}" aria-label="${label}: ${val}. Ввести число"><b id="${key}">${val}</b><small>${label}</small></button><button data-a="${key}" data-v="${up}" aria-label="${label}: больше">+</button></div>`;
  return `<div class="film${T ? " busy" : ""}">${vid(e)}<header class="bar"><button data-a="mini" aria-label="Свернуть тренировку">${ic("back")}</button><div class="segs" role="img" aria-label="Упражнение ${all.indexOf(e) + 1} из ${all.length}">${all.map(z => `<i class="${done(z) ? "y" : ""}${z === e ? " c" : ""}"></i>`).join("")}</div><button data-a="list" aria-label="Все упражнения">${ic("list")}</button><button data-a="menu" aria-label="Ещё">${ic("dots")}</button></header>
  ${T ? `<div id="timer"><span id="tl"></span><strong id="t"></strong><p>${T.kind === "rest" ? '<button id="tplus" data-a="plus">+30 с</button>' : ""}<button id="tstop" data-a="stop"></button></p><i id="tb"></i></div>` : '<button class="mus" data-a="film">Мышцы</button>'}</div>
  <h1 class="ex">${esc(x.name)}</h1><p>${esc(planWord(x))}${lr ? `<br><span class="dim">Прошлый раз: ${show(e, lr)}</span>` : ""}</p>
  <div class="chips">${chips}</div>
  ${n && n.note ? `<p class="tip">${esc(n.note)}</p>` : ""}
  <section class="tech"><h2>Техника</h2>${tech(e)}</section>
  <div class="dock"><div class="in">
  ${busy ? `<button class="go" data-a="early">Записать сейчас</button>`
    : over && ed == null && !form.more ? `<button class="go" data-a="finish">Закончить тренировку</button><button class="plain" data-a="again">Сделать ещё подход</button>`
    : `<div class="steps">${x.timed ? "" : step("w", x.db ? "кг каждая" : x.own ? "доп. кг" : "кг", kg(form.w), -2.5, 2.5)}${step("r", x.timed ? "секунд" : "повторов", form.r, x.timed ? -5 : -1, x.timed ? 5 : 1)}</div>
    ${ed != null ? `<div class="two"><button class="danger" data-a="drop">Удалить</button><button class="go" data-a="saveset">Сохранить</button></div>`
      : x.timed ? `<div class="two"><button data-a="set">Уже сделал</button><button class="go" data-a="work">Старт</button></div>` : `<button class="go" data-a="set">Подход сделан</button>`}`}
  </div></div>`;
}
const vLook = e => {
  const days = [...new Set((S.log[e] || []).map(r => r.d))].sort().reverse().slice(0, 10);
  return `<header class="bar"><button data-a="back" aria-label="Назад">${ic("back")}</button></header>${vid(e, "full")}<h1 class="ex">${esc(EX[e].name)}</h1><p>${esc(EX[e].stretch ? EX[e].reps : planWord(EX[e]))}</p><section class="tech"><h2>Техника</h2>${tech(e)}</section>
  <p><a href="https://www.youtube.com/results?search_query=${encodeURIComponent(EX[e].en + " proper form")}" target="_blank" rel="noopener">Посмотреть на YouTube</a> <span class="dim">нужен интернет</span></p>
  ${days.length ? `<h2>История</h2><dl class="hist">${days.map(d => `<dt>${nice(d)}</dt><dd>${setsOf(e, d).map(s => show(e, s)).join(", ")}</dd>`).join("")}</dl>` : ""}`;
};
const vWarm = () => `<header class="bar"><button data-a="back" aria-label="Назад">${ic("back")}</button></header><h1>Разминка</h1><p class="pre">${esc(WARMTEXT.split("\n").slice(1).join("\n"))}</p>${WARM.map(mv).join("")}<h1 class="gap">Заминка</h1>${COOL.map(mv).join("")}`;
const mv = e => `<section class="mv">${vid(e)}<h2>${esc(EX[e].name)}</h2><p class="dim">${esc(EX[e].stretch ? EX[e].reps : planWord(EX[e]))}</p>${cues(e)}</section>`;
function vProgress() {
  const ws = S.weights, w1 = ws[ws.length - 1], keys = Object.keys(S.log).filter(e => EX[e] && S.log[e].length);
  return `<header class="top"><h1>Прогресс</h1></header>
  <section class="body"><p><b>${w1 ? kg(w1.v) : "?"}</b> кг${ws.length > 1 ? ` <span class="${w1.v >= ws[0].v ? "ok" : "dim"}">${w1.v >= ws[0].v ? "+" : "−"}${kg(Math.abs(w1.v - ws[0].v))} со старта</span>` : ""}</p>${line(ws)}<button data-a="pad" data-v="bw">Записать вес</button></section>
  <p class="dim">Цель 75–76 кг. В день 2900 ккал, 150 г белка, 2,5–3 л воды, 5 г креатина. Вес за неделю не вырос: добавь 250 ккал.</p>
  <h2>Упражнения</h2>${keys.length ? `<ul class="list">${keys.map(e => {
    const f = S.log[e].reduce((m, r) => r.d < m ? r.d : m, "9"), a = best(S.log[e].filter(r => r.d === f)), b = last(e, "9"), up = b.w > a.w || (b.w === a.w && b.r > a.r);
    return `<li><button data-a="look" data-v="${e}">${thumb(e)}<span><b>${esc(EX[e].name)}</b><small>${show(e, a)} → <b class="${up ? "ok" : ""}">${show(e, b)}</b></small></span>${ic("go", 18)}</button></li>`; }).join("")}</ul>` : '<p class="dim">Появятся после первой тренировки.</p>'}
  <h2>Тренировки: ${S.sessions.length}</h2>${S.sessions.length ? `<dl class="hist">${S.sessions.slice(-15).reverse().map(s => `<dt>${nice(s.d)}</dt><dd>${esc(name(dayBy(s.day)))}</dd>`).join("")}</dl>` : ""}`;
}
function line(ws) {
  if (ws.length < 2) return "";
  const v = ws.slice(-30).map(w => w.v), a = Math.min(...v), h = Math.max(...v) - a || 1, X = i => 6 + 308 * i / (v.length - 1), Y = q => 58 - 48 * (q - a) / h;
  return `<svg class="line" viewBox="0 0 320 66" role="img" aria-label="Вес тела от ${kg(v[0])} до ${kg(v[v.length - 1])} кг"><polyline points="${v.map((q, i) => X(i) + "," + Y(q)).join(" ")}"/><circle cx="${X(v.length - 1)}" cy="${Y(v[v.length - 1])}" r="5"/></svg>`;
}
const holdS = () => week() === 1 ? 5 : week() === 2 ? 8 : 10;
const vClips = () => `<section class="kset"><h2>Комплекс: 5 упражнений</h2>${clips.length ? `<p class="dim">Каждое 45 секунд, отдых 15. Начни с 1–2 кругов. Вверху сжимай, внизу расслабляй.</p><ol>${clips.map((c, i) => `<li><video src="${c.u}" muted loop playsinline autoplay></video><div><small>${i + 1} из ${clips.length}</small><h3>${esc(c.t)}</h3><p class="dim">${esc(c.p)}</p></div></li>`).join("")}</ol>` : `<p class="dim">Бот прислал файл gym-kegel.json. Сохрани его в «Файлы» и загрузи сюда один раз.</p><button class="full" data-a="file">Загрузить видео</button>`}</section>`;
const vKegel = () => `<header class="top"><h1>Кегель</h1><p class="dim">10 повторов: ${holdS()} секунд сжать, ${holdS()} расслабить</p></header>
  <div class="ring ${K ? "" : "off"}" id="ring"><div><b id="kn">${K ? "" : "10"}</b><span id="ks">${K ? "" : "повторов"}</span></div></div><p class="dim mid" id="kc">${K ? "" : "Можно сидя, незаметно для других"}</p>
  <button class="${K ? "" : "go"} full" data-a="kegel">${K ? "Остановить" : "Начать"}</button>
  ${K ? "" : vClips()}
  <section class="tech"><h2>Как делать</h2><ul class="cues"><li>Подтяни промежность вверх и внутрь</li><li>Ягодицы, пресс и бёдра расслаблены</li><li>Дыхание не задерживай</li></ul></section><img class="zone" src="media/kegel_zone.png" alt="Где напрягать: промежность, между мошонкой и задним проходом">`;
let extra = false;
const vMore = () => { const dirty = Object.keys(S.dirty).length, dates = reportDates(); return `<header class="top"><h1>Данные</h1></header>
  <section class="xfer"><h2>В Telegram</h2>${dates.length ? `<pre>${esc(reportText(dates))}</pre><button class="${dirty ? "go" : "full"}" data-a="send">${dirty ? "Скопировать отчёт" : "Скопировать ещё раз"}</button><p class="dim mid">${dirty ? "Вставь его в чат с ботом" : "Этот отчёт ты уже копировал"}</p>` : `<p class="dim">Здесь появится отчёт после первой тренировки.</p>`}</section>
  <section class="xfer"><h2>Из Telegram</h2><p class="dim">Нажми в чате с ботом на сообщение с весами или тренировками, оно скопируется целиком.</p><button class="full" data-a="clip">Вставить из Telegram</button></section>
  <button class="plain gap" data-a="extra" aria-expanded="${extra}">${extra ? "Скрыть" : "Ещё: копия записей, обновление"}</button>
  ${extra ? `<div class="menu"><button data-a="sendall">Скопировать отчёт за 7 дней</button><button data-a="share">Отправить через «Поделиться»</button><button data-a="backup">Сохранить копию записей</button><button data-a="file">Загрузить файл</button><button data-a="upd">Проверить обновление</button></div><p class="dim mid" id="off"></p>` : ""}`; };
const vInstall = () => `<header class="top"><img src="icon-180.png" width="84" height="84" alt="" class="logo"><h1>Поставь 30&nbsp;MASS на&nbsp;экран</h1><p class="dim">Это нужно один раз. Потом интернет не понадобится.</p></header>
  <ol class="how"><li>Открой эту страницу в Safari</li><li>Нажми «Поделиться» ${ic("more")}</li><li>Выбери «На экран „Домой“»</li><li>Нажми «Добавить» и открой 30 MASS с экрана</li></ol><button class="full" data-a="link">Скопировать ссылку для Safari</button>`;

// ---------- нижние окна ----------
let onYes = null, pad = null;
function sheet(html, top) { const d = $("#sheet"); d.className = top ? "high" : ""; d.innerHTML = `<div tabindex="-1" autofocus>${html}</div>`; if (!d.open) d.showModal(); }
const closeSheet = () => { const d = $("#sheet"); if (d.open) d.close(); };
function ask(h, p, yes, fn) { onYes = fn; sheet(`<h2>${esc(h)}</h2><p>${esc(p)}</p><div class="two"><button data-a="close">Отмена</button><button class="go" data-a="yes">${esc(yes)}</button></div>`); }
const say = (h, p) => sheet(`<h2>${esc(h)}</h2><p>${esc(p)}</p><button class="full" data-a="close">Понятно</button>`);
function openPad(k) {
  const label = k === "bw" ? "Вес тела, кг" : k === "w" ? "Вес, кг" : EX[open].timed ? "Секунды" : "Повторы"; pad = { k, s: "" };
  sheet(`<p class="dim mid">${label}</p><output id="padv">${k === "bw" ? "0" : k === "w" ? kg(form.w) : form.r}</output><div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9, k === "r" ? "" : ",", 0, "del"].map(c => c === "" ? "<span></span>" : `<button data-a="key" data-v="${c}"${c === "del" ? ' aria-label="Стереть"' : ""}>${c === "del" ? "⌫" : c}</button>`).join("")}</div><div class="two"><button data-a="close">Отмена</button><button class="go" data-a="padok">Готово</button></div>`);
}
const list = () => sheet(`<h2>Упражнения</h2><p class="dim">Тренажёр занят? Выбери другое, это вернётся позже.</p><ul class="list">${exs(S.W.n).map(e => `<li class="${e === open ? "cur" : ""}"><button data-a="open" data-v="${e}">${thumb(e)}<span><b>${esc(EX[e].name)}</b><small class="${done(e) ? "ok" : ""}">${skipped(e, S.W.d) ? "Пропущено" : setsOf(e, S.W.d).length + " из " + EX[e].n}</small></span></button></li>`).join("")}</ul><button class="full" data-a="close">Закрыть</button>`);
const menu = () => { const has = setsOf(open, S.W.d).length, sk = skipped(open, S.W.d); return sheet(`<h2>${esc(EX[open].name)}</h2><div class="menu">${has ? '<button data-a="undo">Отменить последний подход</button>' : ""}${sk ? '<button data-a="unskip">Вернуть упражнение</button>' : done(open) ? "" : '<button data-a="skip">Пропустить упражнение</button>'}<button data-a="note">Добавить заметку</button><button data-a="warm">Разминка и заминка</button><button class="bad" data-a="finish">Закончить тренировку</button></div><button class="full" data-a="close">Закрыть</button>`); };

let K = null;
function kegel() {
  if (K) { clearInterval(K); K = null; render(); return; }
  const h = holdS(), t0 = Date.now(); let was = null;
  const tick = () => {
    const s = (Date.now() - t0) / 1000, i = Math.floor(s / (2 * h)), hold = s % (2 * h) < h;
    if (i >= 10) { clearInterval(K); K = null; beep(); render(); toast("Готово, 10 повторов"); return; }
    if (was !== hold) { was = hold; if (navigator.vibrate) navigator.vibrate(80); }
    const r = $("#ring"); if (!r) return;
    r.classList.toggle("hold", hold); r.style.setProperty("--h", h + "s"); $("#kn").textContent = Math.ceil(h - s % h) || h; $("#ks").textContent = hold ? "сожми" : "расслабь"; $("#kc").textContent = `Повтор ${i + 1} из 10`;
  };
  K = setInterval(tick, 200); render(); tick(); wake();
}
let seen = "";
function render() {
  const ios = /iPhone|iPad/.test(navigator.userAgent), app = navigator.standalone || matchMedia("(display-mode: standalone)").matches, inst = ios && !app;   // у Safari и иконки разная память
  if (S.W && !open) open = nextEx() || exs(S.W.n)[0];
  const work = !inst && !page && S.W && !mini, m = $("#app");
  m.className = work ? "work" : ""; $("#nav").hidden = inst || work || !!page;
  m.innerHTML = inst ? vInstall() : page === "warm" ? vWarm() : page ? vLook(page) : work ? vWork() : { today: vHome, progress: vProgress, kegel: vKegel, more: vMore }[tab]();
  $("#nav").innerHTML = [["today", "Тренировка"], ["progress", "Прогресс"], ["kegel", "Кегель"], ["more", "Данные"]].map(([k, t]) => `<button data-a="tab" data-v="${k}"${k === tab ? ' aria-current="page"' : ""}>${ic(k)}<span>${t}</span></button>`).join("");
  const now = [tab, page, !!work, !!result].join(); m.classList.toggle("in", now !== seen); seen = now;   // мягкое появление только при смене экрана
  document.querySelectorAll("video").forEach(v => { v.muted = true; v.play().catch(() => {}); });
  drawTimer(); if (tab === "more") offline();
}
async function offline() {
  const el = $("#off"); if (!el || !window.caches) return;
  const ver = (await caches.keys()).filter(k => k.startsWith("gym-")).pop(), ok = navigator.serviceWorker && navigator.serviceWorker.controller && ver;
  el.textContent = ok ? `Загружено и работает без интернета. Версия ${ver.slice(4, 8)}.` : "Загружаю в телефон. Подержи приложение открытым с интернетом.";
}
const go = p => { page = p; closeSheet(); scrollTo(0, 0); render(); };
const bump = (k, v) => { form[k] = Math.max(k === "w" ? 0 : 1, Math.min(k === "w" ? 400 : EX[open].timed ? 600 : 100, form[k] + v)); $("#" + k).textContent = k === "w" ? kg(form.w) : form.r; };
const ACT = {
  tab: v => { tab = v; result = pick = null; go(null); }, look: go, back: () => go(null), warm: () => go("warm"), home: () => { result = null; go(null); },
  pick: v => { pick = +v; render(); }, start: v => startDay(+v), resume: () => { mini = false; render(); scrollTo(0, 0); wake(); }, mini: () => { mini = true; tab = "today"; render(); scrollTo(0, 0); },
  list, menu, close: closeSheet, yes: () => { closeSheet(); const f = onYes; onYes = null; if (f) f(); },
  open: v => { open = v; form = null; closeSheet(); render(); scrollTo(0, 0); }, film: () => $(".film").classList.toggle("all"),
  w: v => bump("w", +v), r: v => bump("r", +v), pad: openPad,
  key: v => { if (v === "del") pad.s = pad.s.slice(0, -1); else if (v === ",") { if (pad.s && !pad.s.includes(",")) pad.s += ","; } else if (/^\d{0,2}$|^\d{1,3},\d?$/.test(pad.s)) pad.s = pad.s === "0" ? v : pad.s + v; $("#padv").textContent = pad.s || "0"; },
  padok: () => {
    const v = num(pad.s), k = pad.k;
    if (k === "bw") { if (!(v > 30 && v < 250)) { toast("Вес тела от 30 до 250 кг"); return; } const d = iso(); S.weights = S.weights.filter(w => w.d !== d); S.weights.push({ d, v }); touch(d); save(); closeSheet(); render(); toast("Вес записан"); return; }
    if (pad.s) { if (!okSet(open, k === "w" ? v : 0, k === "r" ? v : 1)) { toast(k === "w" ? "Вес до 400 кг" : EX[open].timed ? "От 1 до 600 секунд" : "От 1 до 100 повторов"); return; } form[k] = v; }
    closeSheet(); render();
  },
  set: () => { if (Date.now() - lastTap < 700) return; lastTap = Date.now(); addSet(open, EX[open].timed ? 0 : form.w, form.r); },   // двойное касание не запишет два подхода
  chip: v => { const i = +v; if (form.edit === i) form = null; else { const s = setsOf(open, S.W.d)[i]; form = { e: open, w: s.w, r: s.r, edit: i }; } render(); },
  saveset: () => editSet(open, form.edit, form.w, form.r), drop: () => dropSet(open, form.edit), undo: () => { closeSheet(); dropSet(open, setsOf(open, S.W.d).length - 1); },
  again: () => { form.more = 1; render(); },
  work: () => { startTimer(form.r, "Держи", "work", open); render(); }, early: () => { const T = S.T, s = Math.max(1, Math.round((Date.now() - (T.end - T.sec * 1000)) / 1000)); S.T = null; addSet(T.e, 0, s); },
  plus: () => { S.T.end = Math.max(S.T.end, Date.now()) + 30000; S.T.sec += 30; delete S.T.rung; save(); drawTimer(); }, stop: () => { S.T = null; save(); render(); },
  skip: () => { S.skips.push({ d: S.W.d, e: open }); touch(S.W.d); S.T = null; open = nextEx() || open; form = null; save(); closeSheet(); render(); scrollTo(0, 0); },
  unskip: () => { S.skips = S.skips.filter(s => !(s.d === S.W.d && s.e === open)); touch(S.W.d); form = null; save(); closeSheet(); render(); },
  note: () => { sheet(`<h2>Заметка</h2><textarea id="nt" rows="4" maxlength="500" aria-label="Заметка" placeholder="Болит, тяжело, неудобно…"></textarea><div class="two"><button data-a="close">Отмена</button><button class="go" data-a="notesave">Сохранить</button></div>`, true); $("#nt").focus(); },
  notesave: () => { const t = $("#nt").value.trim(); if (!t) { toast("Заметка пустая"); return; } S.notes.push({ d: S.W.d, e: open, t }); touch(S.W.d); save(); closeSheet(); toast("Заметка сохранена"); },
  finish: () => { if (!exs(S.W.n).some(e => setsOf(e, S.W.d).length)) { closeSheet(); finish(); return; } const left = exs(S.W.n).filter(e => !done(e)).length; if (left) ask("Закончить тренировку?", `Не сделано упражнений: ${left}. Их перенесу на следующие тренировки.`, "Закончить", finish); else { closeSheet(); finish(); } },
  send: () => sendReport(false), sendall: () => sendReport(true), share: () => sendReport(false, true),
  extra: () => { extra = !extra; render(); }, tg: () => { closeSheet(); location.href = "tg://"; }, backup, kegel,
  clip: async () => { let t = ""; try { t = await navigator.clipboard.readText(); } catch (e) { /* нет доступа: вставит вручную */ } if (/GYM[WS]|Веса для 30 MASS/.test(t)) { load(t); return; } sheet(`<h2>Вставь сообщение</h2><textarea id="nt" rows="4" aria-label="Сообщение от бота" placeholder="GYM…"></textarea><div class="two"><button data-a="close">Отмена</button><button class="go" data-a="paste">Загрузить</button></div>`, true); },
  paste: () => { const t = $("#nt").value; if (!/GYM[WS]|Веса для 30 MASS/.test(t)) { toast("Это не сообщение бота для приложения"); return; } closeSheet(); load(t); },
  link: async () => { try { await navigator.clipboard.writeText(location.origin + location.pathname); toast("Ссылка скопирована, вставь её в Safari"); } catch (e) { toast("Скопируй адрес вручную"); } },
  file: () => { const i = $("#file"); i.value = ""; i.click(); },
  upd: async () => {
    const r = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (!r) { toast("Открой приложение с интернетом"); return; }
    try { await r.update(); toast(r.installing || r.waiting ? "Обновляю, подожди минуту" : "Уже последняя версия"); } catch (e) { toast("Нет интернета, попробуй позже"); }
  },
};
document.addEventListener("click", e => {
  if (e.target.id === "sheet") { closeSheet(); return; }
  const b = e.target.closest("[data-a]"); if (!b) return;
  if (!audio) { const A = window.AudioContext || window.webkitAudioContext; if (A) audio = new A(); } if (audio && audio.state !== "running") audio.resume().catch(() => {});
  ACT[b.dataset.a](b.dataset.v);
});
// поле файла постоянно лежит на странице: временное айфон может выбросить, пока открыт выбор файла
$("#file").addEventListener("change", async () => {
  const f = $("#file").files[0]; if (!f) return;
  sheet(`<h2>Загружаю файл</h2><p class="dim">${esc(f.name)}, ${(f.size / 1e6).toFixed(1)} МБ</p>`);
  let t; try { t = await new Response(f).text(); } catch (e) { say("Файл не прочитался", `${f.name}: ${e.message}. Сохрани его в «Файлы» на айфоне и попробуй ещё раз.`); return; }
  closeSheet(); load(t);
});
document.addEventListener("error", e => {   // если ролик не играет, это видно словами, а не чёрным экраном
  const v = e.target; if (v.tagName !== "VIDEO" || !v.closest(".kset") || v.nextElementSibling.querySelector(".bad")) return;
  v.nextElementSibling.insertAdjacentHTML("beforeend", `<p class="bad">Видео не открылось, код ${v.error ? v.error.code : "?"}</p>`);
}, true);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {}); drawTimer(); wake(); if (!S.W && !K && !$("#sheet").open) render(); } });
setInterval(() => S.T && drawTimer(), 250);
if (!S.extra) {   // первая версия с переносом: разобрать уже законченную последнюю тренировку
  const l = S.sessions.filter(s => s.d >= daysAgo(7)).sort((a, b) => a.d < b.d ? -1 : 1).pop(); S.extra = []; if (l && Object.values(S.log).some(r => r.some(x => x.d === l.d))) carry(l.day, l.d); save();
}
if (S.W && S.W.d !== iso()) { if (exs(S.W.n).some(e => setsOf(e, S.W.d).length)) mini = true; else { S.W = S.T = null; save(); } }
if (S.W) wake();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
if ("serviceWorker" in navigator) {
  const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register("sw.js").catch(console.error);
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (had && !S.W && !K && !$("#sheet").open) location.reload(); else if (tab === "more") offline(); });
}
render();
readClips();
