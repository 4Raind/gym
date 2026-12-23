// Всё приложение лежит в телефоне: сеть нужна только для первой установки и обновлений.
const C = "gym-b7cb40b741", FILES = ["./", "app.js", "data.js", "icon-180.png", "icon-512.png", "index.html", "manifest.webmanifest", "media/ab_roller.mp4", "media/bench.mp4", "media/cable_lateral.mp4", "media/calf.mp4", "media/cat.mp4", "media/chest_stretch.mp4", "media/child.mp4", "media/crossover.mp4", "media/curl.mp4", "media/db_ohp.mp4", "media/db_row.mp4", "media/dips.mp4", "media/face_pull.mp4", "media/hammer.mp4", "media/hip_flexor.mp4", "media/incline_db.mp4", "media/kegel_zone.png", "media/lat_close.mp4", "media/lat_wide.mp4", "media/lateral.mp4", "media/leg_curl.mp4", "media/leg_press.mp4", "media/leg_raise.mp4", "media/overhead_tri.mp4", "media/plank.mp4", "media/preacher.mp4", "media/pullover.mp4", "media/pullups.mp4", "media/pushdown.mp4", "media/rdl.mp4", "media/rear_delt.mp4", "media/rev_crunch.mp4", "media/side_bridge.mp4", "media/split_squat.mp4", "style.css"];
self.addEventListener("install", e => e.waitUntil(
  caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("gym-") && k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(answer(e.request));
});
async function answer(req) {
  const c = await caches.open(C);
  const hit = await c.match(req, { ignoreSearch: true }) || (req.mode === "navigate" && await c.match("./"));
  if (!hit) return fetch(req);
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
  if (!range) return hit;
  // Safari просит видео кусками и без ответа 206 его не играет
  const b = await hit.arrayBuffer(), n = b.byteLength;
  let from = range[1] === "" ? Math.max(0, n - Number(range[2])) : Number(range[1]);
  let to = range[1] === "" || range[2] === "" ? n - 1 : Math.min(n - 1, Number(range[2]));
  if (from >= n || from > to) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${n}` } });
  return new Response(b.slice(from, to + 1), { status: 206, headers: {
    "Content-Type": hit.headers.get("Content-Type") || "video/mp4", "Accept-Ranges": "bytes",
    "Content-Range": `bytes ${from}-${to}/${n}`, "Content-Length": String(to - from + 1) } });
}
