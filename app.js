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
const EMPTY = { start: null, next_day: 1, log: {}, sessions: [], weights: [], skips: [], notes: [], coach: {}, dirty: {}, W: null, T: null };
let S = { ...EMPTY };
try { S = { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch (e) { console.error(e); }
let tab = "today", open = null, form = null;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast("Не удалось сохранить: в телефоне нет места"); }
}
const touch = d => { S.dirty[d] = 1; };

// ---------- логика тренировки (та же, что в боте) ----------
const dayBy = n => [...DAYS, LIGHT].find(d => d.n === n);
const week = () => S.start ? Math.max(1, Math.floor((new Date(iso()) - new Date(S.start)) / 6048e5) + 1) : 1;
const exs = n => dayBy(n).ex.filter(e => e !== "rdl" || week() >= 3);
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
  S.start = S.start || iso(); S.W = { n, d: iso() }; open = nextEx(); form = null; save(); render(); wake();
}
function addSet(e, w, r) {
  if (!(w >= 0 && w <= 400 && Number.isInteger(r) && r >= 1 && r <= (EX[e].timed ? 600 : 100))) { toast("Проверь вес и повторы"); return; }
  (S.log[e] = S.log[e] || []).push({ d: S.W.d, w, r }); touch(S.W.d); form = null;
  if (done(e)) {
    open = nextEx();
    if (open) startTimer(120, "Дальше: " + EX[open].name); else S.T = null;
  } else startTimer(HEAVY.includes(e) ? 120 : 75, `Отдых. Потом подход ${setsOf(e, S.W.d).length + 1} из ${EX[e].n}`);
  save(); render(); scrollTo(0, 0);
}
function undo(e) {
  const rows = S.log[e] || [], i = rows.map(r => r.d).lastIndexOf(S.W.d);
  if (i >= 0) { rows.splice(i, 1); toast("Последний подход удалён"); }
  S.skips = S.skips.filter(s => !(s.d === S.W.d && s.e === e));
  S.T = null; form = null; touch(S.W.d); save(); render();
}
function finish() {
  const { n, d } = S.W, any = exs(n).some(e => setsOf(e, d).length);
  if (any) {
    if (!S.sessions.some(s => s.d === d && s.day === n)) S.sessions.push({ d, day: n });
    if (n !== LIGHT.n) S.next_day = n % DAYS.length + 1;
    touch(d);
  }
  S.W = S.T = open = form = null; save(); render(); scrollTo(0, 0);
}

// ---------- таймер: считает по часам, поэтому не сбивается, если телефон уснул ----------
let audio, lock;
function startTimer(sec, label, kind = "rest", e = null) { S.T = { end: Date.now() + sec * 1000, sec, label, kind, e }; save(); drawTimer(); }
function drawTimer() {
  const box = $("#timer"), T = S.T;
  if (!T) { box.hidden = true; return; }
  const left = Math.ceil((T.end - Date.now()) / 1000);
  if (left <= 0 && T.kind === "work") { const late = Date.now() - T.end; S.T = null; if (S.W) { late < 5000 && beep(); addSet(T.e, 0, T.sec); } return; }
  if (left <= 0 && !T.rung) { T.rung = 1; save(); if (left > -5) beep(); }
  if (left < -600) { S.T = null; save(); box.hidden = true; return; }
  const html = left > 0
    ? `<strong>${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}</strong><span>${esc(T.label)}</span>${T.kind === "rest" ? '<button data-a="plus">+30</button>' : ""}<button data-a="stop">Стоп</button><i style="width:${Math.min(100, 100 * left / T.sec)}%"></i>`
    : `<strong>Пора!</strong><span>${esc(T.label)}</span><button data-a="stop">Ок</button>`;
  box.hidden = false; box.classList.toggle("end", left <= 0);
  if (box.dataset.h !== html) { box.innerHTML = html; box.dataset.h = html; }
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
function reportText(dates) {
  const lines = ["🏋️ Отчёт из приложения"];
  const code = "\nGYM1 " + JSON.stringify(dates.map(pack));
  for (const p of dates.map(pack)) {
    lines.push("", nice(p.d) + (p.ses.length ? ". " + p.ses.map(n => dayBy(n).title).join(", ") : ""));
    for (const e in p.log) lines.push("• " + EX[e].name + ": " + p.log[e].map(([w, r]) => show(e, { w, r })).join(", "));
    if (p.bw) lines.push("Вес: " + kg(p.bw) + " кг");
  }
  const human = lines.join("\n");
  return human.length + code.length < 3900 ? human + "\n" + code : lines[0] + "\n" + code;
}
async function sendReport(all) {
  let dates = (all ? [...new Set([...Object.values(S.log).flat().map(r => r.d), ...S.weights.map(w => w.d), ...S.notes.map(n => n.d), ...S.skips.map(s => s.d)])].filter(d => d >= daysAgo(7)) : Object.keys(S.dirty)).sort();
  if (!dates.length) { toast("Пока отправлять нечего"); return; }
  let part = dates.slice();   // лимит Telegram: 4096 знаков в сообщении
  while (part.length > 1 && reportText(part).length > 3900) part.pop();
  const text = reportText(part);
  if (text.length > 4000) { toast("Отчёт слишком длинный: сократи заметки за этот день"); return; }
  const before = JSON.stringify(part.map(pack));
  try {
    if (navigator.share) await navigator.share({ text });
    else { await navigator.clipboard.writeText(text); toast("Отчёт скопирован: вставь его в чат с ботом"); }
  } catch (e) { if (e.name !== "AbortError") toast("Не получилось открыть отправку"); return; }
  if (JSON.stringify(part.map(pack)) === before) part.forEach(d => delete S.dirty[d]);
  save(); render();
  if (part.length < dates.length) toast("Дней много: нажми ещё раз, чтобы отправить остальные");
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
function load(text) {
  const m = /GYMW\s*(\{[\s\S]*\})/.exec(text);
  let j; try { j = JSON.parse(m ? m[1] : text); } catch (e) { toast("Не похоже на данные для приложения"); return; }
  if (m) { const c = cleanCoach(j); S.coach = { ...S.coach, ...c }; save(); render(); toast("Новые веса загружены: " + Object.keys(c).length); return; }
  if (!j || !j.gymStart) { toast("Это не файл приложения"); return; }
  if (Object.keys(S.log).length && !confirm("В приложении уже есть записи. Заменить их данными из файла?")) return;
  const log = {}; for (const e in j.log || {}) if (EX[e]) log[e] = arr(j.log[e]).filter(goodSet).map(({ d, w, r }) => ({ d, w, r }));
  const day = n => !!dayBy(n);
  S = { ...EMPTY, dirty: {}, log, start: isDate(j.start) ? j.start : iso(), next_day: DAYS.some(d => d.n === j.next_day) ? j.next_day : 1, coach: cleanCoach(j.coach),
    sessions: arr(j.sessions).filter(s => isDate(s.d) && day(s.day)), weights: arr(j.weights).filter(w => isDate(w.d) && w.v > 30 && w.v < 250),
    skips: arr(j.skips).filter(s => isDate(s.d) && EX[s.e]), notes: arr(j.notes).filter(n => isDate(n.d)).map(n => ({ d: n.d, e: EX[n.e] ? n.e : null, t: String(n.t).slice(0, 500) })) };
  save(); tab = "today"; render(); toast("Готово, твои тренировки на месте");
}
async function backup() {
  const { W, T, dirty, ...d } = S, f = new File([JSON.stringify({ gymStart: 1, ...d })], `30mass-${iso()}.json`, { type: "application/json" });
  try {
    if (navigator.canShare && navigator.canShare({ files: [f] })) await navigator.share({ files: [f] });
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  } catch (e) { if (e.name !== "AbortError") toast("Не получилось сохранить копию"); }
}

// ---------- экраны ----------
let tt; function toast(t) { const b = $("#toast"); b.textContent = t; b.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => b.classList.remove("on"), 3200); }
const vid = e => `<video src="media/${e}.mp4" autoplay loop muted playsinline aria-label="${esc(EX[e].name)}"></video>`;
const cues = e => `<ul class="cues">${EX[e].cues.map(c => `<li>${esc(c)}</li>`).join("")}</ul>`;
const word = n => n === 1 ? "подход" : n < 5 ? "подхода" : "подходов";
const repsWord = x => x.timed ? x.reps.replace(/\s*с(?=\s|$)/, " секунд") : /отказа/.test(x.reps) ? x.reps : x.reps.replace(/^(\d+(?:–\d+)?)/, "$1 повторов");

function vToday() {
  if (S.W) return open ? vEx(open) : vDone();
  const d = dayBy(S.next_day), dirty = Object.keys(S.dirty).length;
  return `<h1>День ${d.n}. ${esc(d.title)}</h1><p class="dim">${S.sessions.length ? "Тренировок: " + S.sessions.length + ". " : ""}Неделя ${week()}</p>
  <button class="go wide" data-a="start" data-v="${d.n}">Начать тренировку</button>
  ${dirty ? `<div class="card"><p>Отчёт ещё не отправлен: ${Object.keys(S.dirty).sort().map(nice).join(", ")}</p><button class="wide" style="background:#343847" data-a="send">Отправить отчёт Claude</button><p class="dim small">Выбери Telegram и чат с ботом. Нужен интернет.</p></div>` : ""}
  ${!Object.keys(S.log).length ? `<div class="card"><p><b>Первый запуск</b></p><p class="dim">Бот прислал тебе файл gym-start.json. Сохрани его в «Файлы» и загрузи сюда: появятся твои тренировки и веса.</p><button class="wide" style="background:#343847" data-a="file">Загрузить файл</button></div>` : ""}
  <h2>Что сегодня</h2><ul class="list">${exs(d.n).map(e => { const t = target(e, iso()), x = EX[e]; return `<li><button data-a="look" data-v="${e}"><b>${esc(x.name)}</b><span class="dim small">${x.timed ? t.r + " с" : t.w ? kg(t.w) + " кг" : "свой вес"}, ${x.n} ${word(x.n)}</span></button></li>`; }).join("")}</ul>
  <h2>Другой день</h2><ul class="list">${[...DAYS, LIGHT].filter(z => z.n !== d.n).map(z => `<li><button data-a="start" data-v="${z.n}"><b>${z === LIGHT ? "" : z.n + ". "}${esc(z.title)}</b></button></li>`).join("")}</ul>`;
}
function vEx(e) {
  const x = EX[e], d = S.W.d, sets = setsOf(e, d), k = sets.length, t = target(e, d), n = coach(e, d), lr = last(e, d), fin = done(e);
  if (!form || form.e !== e) form = { e, w: t.w, r: t.r };
  const cells = Array.from({ length: Math.max(x.n, k) }, (_, i) => `<span class="${i < k ? "done" : i === k && !fin ? "now" : ""}">${i < k ? show(e, sets[i]) : i + 1}</span>`).join("");
  const w = x.timed ? "" : `<div><label for="w">${x.db ? "Одна гантель, кг" : x.own ? "Доп. вес, кг" : "Вес, кг"}</label><div class="step"><button data-a="w" data-v="-2.5" aria-label="Меньше вес">−</button><input id="w" inputmode="decimal" value="${kg(form.w)}"><button data-a="w" data-v="2.5" aria-label="Больше вес">+</button></div></div>`;
  return `<p class="dim">${esc(dayBy(S.W.n).title)}, ${exs(S.W.n).indexOf(e) + 1} из ${exs(S.W.n).length}</p><h1>${esc(x.name)}</h1>
  <p>${x.n} ${word(x.n)} ${/отказа/.test(x.reps) ? "" : "по "}${esc(repsWord(x))}${lr ? `<br><span class="dim">Прошлый раз: ${show(e, lr)}</span>` : ""}</p>
  <div class="sets">${cells}</div>
  <div class="pick"${x.timed ? ' style="grid-template-columns:1fr"' : ""}>${w}<div><label for="r">${x.timed ? "Секунды" : "Повторы"}</label><div class="step"><button data-a="r" data-v="${x.timed ? -5 : -1}" aria-label="Меньше">−</button><input id="r" inputmode="numeric" value="${form.r}"><button data-a="r" data-v="${x.timed ? 5 : 1}" aria-label="Больше">+</button></div></div></div>
  ${x.timed ? `<button class="go" data-a="work">Старт</button><button class="wide" data-a="set">Уже сделал, записать</button>` : `<button class="go" data-a="set">Подход сделан</button>`}
  ${n && n.note ? `<div class="card">${esc(n.note)}</div>` : ""}${vid(e)}
  <div class="card">${cues(e)}${x.feel ? `<p><span class="ok">Должно работать:</span> ${esc(x.feel)}</p>` : ""}${x.mist ? `<p><span class="bad">Ошибка:</span> ${esc(x.mist)}</p>` : ""}</div>
  <div class="row"><button data-a="undo">Отменить подход</button><button data-a="skip">Пропустить</button></div>
  <h2>Упражнения</h2><p class="dim small">Тренажёр занят? Нажми на другое, это вернётся позже.</p>${exList()}
  <button class="wide" data-a="warm">Разминка и заминка</button>
  <h2>Заметка</h2><textarea id="note" rows="2" maxlength="500" placeholder="Болит, тяжело, неудобно…"></textarea><button class="wide" data-a="note">Сохранить заметку</button>
  <button class="wide" data-a="finish">Закончить тренировку</button>`;
}
const exList = () => `<ul class="list">${exs(S.W.n).map(e => `<li class="${e === open ? "cur" : ""}"><button data-a="open" data-v="${e}"><b>${esc(EX[e].name)}</b><span class="${done(e) ? "ok" : "dim"}">${skipped(e, S.W.d) ? "пропуск" : setsOf(e, S.W.d).length + "/" + EX[e].n}</span></button></li>`).join("")}</ul>`;
const vDone = () => `<h1>Все упражнения сделаны</h1><p class="dim">Проверь и закрой тренировку.</p><button class="go wide" data-a="finish">Закончить тренировку</button><h2>Сегодня</h2>${exList()}<button class="wide" data-a="warm">Заминка</button>`;
const vWarm = () => `<button data-a="back">Назад</button><h2>Разминка</h2><p style="white-space:pre-line">${esc(WARMTEXT)}</p>${WARM.map(small).join("")}<h2>Заминка</h2>${COOL.map(small).join("")}`;
const small = e => `<div class="card"><b>${esc(EX[e].name)}</b><p class="dim">${esc(EX[e].reps)}</p>${vid(e)}${cues(e)}</div>`;
function vLook(e) { const x = EX[e]; return `<button data-a="back">Назад</button><h1 style="margin-top:16px">${esc(x.name)}</h1>${vid(e)}<div class="card">${cues(e)}<p><span class="ok">Должно работать:</span> ${esc(x.feel)}</p><p><span class="bad">Ошибка:</span> ${esc(x.mist)}</p></div>`; }
function vProgress() {
  const ws = S.weights, rows = Object.keys(S.log).filter(e => EX[e] && S.log[e].length).map(e => {
    const f = S.log[e].reduce((m, r) => r.d < m ? r.d : m, "9"), a = best(setsOf(e, f)), b = last(e, "9");
    return `<li><button data-a="look" data-v="${e}"><b>${esc(EX[e].name)}</b><span>${show(e, a)} → <span class="${b.w > a.w || (b.w === a.w && b.r > a.r) ? "ok" : ""}">${show(e, b)}</span></span></button></li>`; }).join("");
  return `<h1>Прогресс</h1><div class="card"><p>Вес тела: <b>${ws.length ? kg(ws[ws.length - 1].v) + " кг" : "ещё не записан"}</b>${ws.length > 1 ? `<br><span class="dim">Старт ${kg(ws[0].v)} кг, цель 75–76 кг</span>` : ""}</p>
  <div class="row"><input class="in" id="bw" inputmode="decimal" placeholder="Например 72,8" aria-label="Вес тела, кг"><button style="background:#343847;flex:none" data-a="bw">Записать</button></div></div>
  <h2>Упражнения</h2>${rows ? `<p class="dim small">Первый и последний лучший подход</p><ul class="list">${rows}</ul>` : '<p class="dim">Появится после первой тренировки.</p>'}
  <h2>Тренировки</h2>${S.sessions.length ? S.sessions.slice(-12).reverse().map(s => `<p>${nice(s.d)}  <span class="dim">${esc(dayBy(s.day).title)}</span></p>`).join("") : '<p class="dim">Пока нет.</p>'}`;
}
function vKegel() {
  const h = week() === 1 ? 5 : week() === 2 ? 8 : 10;
  return `<h1>Кегель</h1><p>10 повторов: сжать на ${h} секунд, расслабить на ${h} секунд.</p><button class="go wide" data-a="kegel">${kg_ ? "Стоп" : "Начать"}</button>
  <p id="kg" style="font-size:29px;font-weight:800;text-align:center;min-height:44px;margin-top:14px"></p>
  <img class="pic" style="aspect-ratio:auto" src="media/kegel_zone.png" alt="Где напрягать: промежность">
  <div class="card"><ul class="cues"><li>Подтяни промежность вверх и внутрь</li><li>Ягодицы, пресс и бёдра расслаблены</li><li>Дыхание не задерживай</li></ul></div>
  <h2>Питание на день</h2><p>2900 ккал, 150 г белка, 2,5–3 л воды, креатин 5 г.</p><p class="dim">Вес за неделю не растёт: добавь 250 ккал, это стакан молока и горсть орехов.</p>`;
}
const vMore = () => `<h1>Данные</h1><h2>Отчёт для Claude</h2><p class="dim">Выбери Telegram и чат с ботом. Вечером придёт разбор и новые веса.</p>
  <button class="go wide" data-a="send">Отправить отчёт</button><button class="wide" data-a="sendall">Отправить ещё раз за 7 дней</button>
  <h2>Веса от Claude</h2><p class="dim">Скопируй сообщение бота, которое начинается с GYMW, и вставь.</p><textarea id="paste" rows="2" aria-label="Сообщение с весами"></textarea><button class="wide" data-a="paste">Загрузить веса</button>
  <h2>Копия</h2><p class="dim">Записи лежат только в этом телефоне. Удалишь приложение, они пропадут, поэтому раз в неделю сохраняй копию.</p>
  <div class="row"><button data-a="backup">Сохранить копию</button><button data-a="file">Загрузить файл</button></div>
  <p class="dim small" id="off" style="margin-top:22px"></p>`;

let kg_ = null;
function kegel() {
  if (kg_) { clearInterval(kg_); kg_ = null; render(); return; }
  const h = week() === 1 ? 5 : week() === 2 ? 8 : 10, t0 = Date.now(); let was = "";
  kg_ = setInterval(() => {
    const s = Math.floor((Date.now() - t0) / 1000), i = Math.floor(s / (2 * h)), hold = s % (2 * h) < h, el = $("#kg");
    if (i >= 10) { clearInterval(kg_); kg_ = null; beep(); render(); toast("Готово, 10 повторов"); return; }
    if (el) { el.textContent = `${hold ? "Сожми" : "Расслабь"}  ${h - s % h}`; el.className = hold ? "hot" : "ok"; el.setAttribute("aria-label", `Повтор ${i + 1} из 10`); }
    if (was !== hold + "" && navigator.vibrate) navigator.vibrate(80); was = hold + "";
  }, 200); render(); wake();
}
let page = null;
function render() {
  const ios = /iPhone|iPad/.test(navigator.userAgent), app = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
  if (ios && !app) {   // у Safari и иконки разная память: записи начинаем только в приложении
    $("#nav").hidden = true;
    $("#app").innerHTML = `<h1>Поставь приложение на экран</h1><p>Открой эту страницу в Safari.</p><ul class="cues" style="list-style:decimal"><li>Нажми «Поделиться»: квадрат со стрелкой вверх</li><li>Выбери «На экран „Домой“»</li><li>Нажми «Добавить» и открой 30 MASS с экрана</li></ul><p class="dim">После первого запуска приложению не нужен интернет.</p>`; return;
  }
  $("#app").innerHTML = page === "warm" ? vWarm() : page ? vLook(page) : { today: vToday, progress: vProgress, kegel: vKegel, more: vMore }[tab]();
  $("#nav").innerHTML = [["today", "Тренировка"], ["progress", "Прогресс"], ["kegel", "Кегель"], ["more", "Данные"]].map(([k, t]) => `<button data-a="tab" data-v="${k}"${k === tab ? ' aria-current="page"' : ""}>${t}</button>`).join("");
  document.querySelectorAll("video").forEach(v => { v.muted = true; v.play().catch(() => {}); });
  drawTimer(); if (tab === "more") offline();
}
async function offline() {
  const el = $("#off"); if (!el || !window.caches) return;
  const ok = navigator.serviceWorker && navigator.serviceWorker.controller && (await caches.keys()).some(k => k.startsWith("gym-"));
  el.textContent = ok ? "Приложение загружено и работает без интернета." : "Загружаю в телефон. Подержи приложение открытым с интернетом.";
}
const ACT = {
  tab: v => { tab = v; page = null; scrollTo(0, 0); render(); }, start: v => startDay(+v), look: v => { page = v; scrollTo(0, 0); render(); },
  back: () => { page = null; scrollTo(0, 0); render(); }, warm: () => { page = "warm"; scrollTo(0, 0); render(); },
  open: v => { open = v; form = null; scrollTo(0, 0); render(); },
  w: v => { form.w = Math.max(0, (num($("#w").value) || 0) + +v); $("#w").value = kg(form.w); }, r: v => { form.r = Math.max(1, (parseInt($("#r").value) || 0) + +v); $("#r").value = form.r; },
  set: () => addSet(open, EX[open].timed ? 0 : num($("#w").value), parseInt($("#r").value)),
  work: () => { const s = parseInt($("#r").value); if (s >= 1 && s <= 600) startTimer(s, EX[open].name, "work", open); },
  undo: () => undo(open), skip: () => { if (!done(open)) S.skips.push({ d: S.W.d, e: open }); touch(S.W.d); S.T = null; open = nextEx(); form = null; save(); render(); scrollTo(0, 0); },
  finish: () => { const left = exs(S.W.n).filter(e => !done(e)).length; if (!left || confirm(`Не сделано упражнений: ${left}. Закончить тренировку?`)) finish(); },
  note: () => { const t = $("#note").value.trim(); if (!t) return; S.notes.push({ d: S.W.d, e: open, t }); touch(S.W.d); save(); $("#note").value = ""; toast("Заметка сохранена"); },
  bw: () => { const v = num($("#bw").value); if (!(v > 30 && v < 250)) { toast("Напиши вес в килограммах"); return; } const d = iso(); S.weights = S.weights.filter(w => w.d !== d); S.weights.push({ d, v }); touch(d); save(); render(); toast("Вес записан"); },
  plus: () => { S.T.end += 30000; S.T.sec += 30; save(); drawTimer(); }, stop: () => { S.T = null; save(); drawTimer(); },
  send: () => sendReport(false), sendall: () => sendReport(true), backup, kegel, paste: () => load($("#paste").value),
  file: () => { const i = document.createElement("input"); i.type = "file"; i.accept = ".json,application/json"; i.onchange = async () => i.files[0] && load(await i.files[0].text()); i.click(); },
};
document.addEventListener("click", e => {
  const b = e.target.closest("[data-a]"); if (!b) return;
  if (!audio) { const A = window.AudioContext || window.webkitAudioContext; if (A) audio = new A(); } if (audio && audio.state !== "running") audio.resume().catch(() => {});
  ACT[b.dataset.a](b.dataset.v);
});
document.addEventListener("input", e => { if (form && e.target.id === "w") form.w = num(e.target.value) || 0; if (form && e.target.id === "r") form.r = parseInt(e.target.value) || 0; });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { drawTimer(); wake(); } });
setInterval(() => S.T && drawTimer(), 250);
if (S.W) { open = nextEx(); wake(); }
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
if ("serviceWorker" in navigator) { navigator.serviceWorker.register("sw.js").catch(console.error); navigator.serviceWorker.addEventListener("controllerchange", () => tab === "more" && offline()); }
render();
