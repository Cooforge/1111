'use strict';
const $ = i => document.getElementById(i), R2 = Math.PI / 180;
const DIR = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const COL = ['#22e58a', '#ffd23f', '#ff8a1f', '#ff3b3b'];
const SENS = [   // acc: bỏ tín hiệu yếu hơn (m) | mv: tốc độ tối thiểu (m/s) | k,lo,hi: ngưỡng vị trí | a: độ bám tốc độ
  { n: 'Thường', acc: 30, mv: .5, k: .4, lo: 1.5, hi: 6, a: .45, st: 1.6 },
  { n: 'Cao', acc: 40, mv: .35, k: .25, lo: 1, hi: 3, a: .6, st: 1.2 },
  { n: 'Cao nhất', acc: 60, mv: .2, k: .15, lo: .6, hi: 1.5, a: .8, st: .9 }
];
const S = { on: 0, paused: 0, dist: 0, dd: 0, sl: 2, dp: null, pf: 0, fd: .016, sv: 0, sAt: 0, gv: 0, gAt: 0, gAcc: 99, stride: .7, pd: 0, nst: 0, ls: 0, sd: 0, g: 9.8, up: 0, ints: [], walk: 0, t: 0, max: 0, pts: [], last: null, v: 0, tv: 0, h: 0, gh: null, cmp: null, gm: 60, fixAt: 0, sc: 0, lt: 0, w: null, dm: null };

/* ---------- Tính toán ---------- */
const hav = (a, b) => {
  const p = (b.lat - a.lat) * R2, l = (b.lon - a.lon) * R2;
  const x = Math.sin(p / 2) ** 2 + Math.cos(a.lat * R2) * Math.cos(b.lat * R2) * Math.sin(l / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(x));
};
const fmt = ms => {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), c = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(c).padStart(2, '0');
};

/* ---------- Đồng hồ tốc độ (SVG) ---------- */
const pt = (a, r) => { a *= R2; return [100 + r * Math.sin(a), 100 - r * Math.cos(a)].map(n => n.toFixed(2)).join(' '); };
const arc = (a, b, r) => `M${pt(a, r)}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${pt(b, r)}`;
function build() {
  let a = '', b = '';
  COL.forEach((c, i) => {
    const d = arc(-135 + i * 67.5, -135 + (i + 1) * 67.5 - (i < 3 ? 1.2 : 0), 76);
    a += `<path d="${d}" stroke="${c}" opacity=".22"/>`;
    b += `<path d="${d}" stroke="${c}"/>`;
  });
  $('segs').innerHTML = a; $('segsOn').innerHTML = b; labels();
}
function labels() {
  let h = '';
  for (let i = 0; i <= 4; i++) {
    const [x, y] = pt(-135 + i * 67.5, 56).split(' ');
    h += `<text x="${x}" y="${y}" dy=".35em">${Math.round(S.gm * i / 4)}</text>`;
  }
  $('lbls').innerHTML = h;
}

/* ---------- Bản đồ la bàn (canvas) ---------- */
function drawMap() {
  const c = $('map'), k = window.devicePixelRatio || 1, w = Math.round(c.getBoundingClientRect().width * k);
  if (!w) return;
  if (c.width !== w) { c.width = c.height = w; }
  const x = c.getContext('2d'), R = w / 2, cur = S.dp;
  x.clearRect(0, 0, w, w);
  x.strokeStyle = 'rgba(255,255,255,.12)'; x.lineWidth = k;
  [.34, .67, 1].forEach(m => { x.beginPath(); x.arc(R, R, R * m - k, 0, 7); x.stroke(); });
  x.fillStyle = 'rgba(255,255,255,.35)'; x.font = `600 ${11 * k}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('N', R, 12 * k); x.fillText('S', R, w - 12 * k); x.fillText('E', w - 12 * k, R); x.fillText('W', 12 * k, R);
  let L = [], mx = 30;
  if (cur) {
    const c0 = Math.cos(cur.lat * R2);
    L = S.pts.slice(-500).map(p => [(p[1] - cur.lon) * 111320 * c0, (p[0] - cur.lat) * 110574]);
    if (L.length) L[L.length - 1] = [0, 0];
    L.forEach(p => { mx = Math.max(mx, Math.hypot(p[0], p[1])); });
  }
  const tgt = R * .75 / mx;
  S.sc = S.sc ? S.sc + (tgt - S.sc) * (1 - Math.exp(-S.fd / .4)) : tgt;
  if (L.length > 1) {
    x.save(); x.lineJoin = x.lineCap = 'round'; x.lineWidth = 4 * k; x.strokeStyle = '#22e58a'; x.shadowColor = '#22e58a'; x.shadowBlur = 10 * k;
    x.beginPath(); L.forEach((p, i) => { const px = R + p[0] * S.sc, py = R - p[1] * S.sc; i ? x.lineTo(px, py) : x.moveTo(px, py); });
    x.stroke(); x.restore();
  }
  x.save(); x.translate(R, R); x.rotate(S.h * R2);
  x.fillStyle = '#2f8cff'; x.shadowColor = '#2f8cff'; x.shadowBlur = 12 * k;
  x.beginPath(); x.moveTo(0, -13 * k); x.lineTo(10 * k, 11 * k); x.lineTo(0, 6 * k); x.lineTo(-10 * k, 11 * k); x.closePath(); x.fill(); x.restore();
}

/* ---------- Vòng lặp hiển thị ---------- */
function loop() {
  const tn = performance.now(), fd = Math.min(.1, S.pf ? (tn - S.pf) / 1000 : .016); S.pf = tn; S.fd = fd;
  const now = Date.now(), run = S.on && !S.paused;
  const gv = now - S.gAt < 2500 ? S.gv : 0, sv = S.walk && now - S.sAt < 1300 ? S.sv : 0;
  const tg = !run ? 0 : sv && gv ? (S.gAcc <= 15 ? gv * .6 + sv * .4 : sv) : sv || gv;
  S.v += (tg - S.v) * (1 - Math.exp(-fd / (tg > S.v ? .2 : .35))); if (S.v < .03) S.v = 0;
  const kmh = S.v * 3.6; if (run && kmh > S.max) S.max = kmh;
  // quãng đường: chạy đều theo tốc độ, không bao giờ vượt số liệu GPS đã xác nhận
  const pend = S.dist - S.dd;
  if (S.dist === 0) S.dd = 0; else if (pend > 0) S.dd = pend < .005 ? S.dist : S.dd + Math.min(pend, Math.max(S.v, pend) * fd);
  const ds = S.dd < 1e4 ? S.dd.toFixed(2) : S.dd.toFixed(1);
  if ($('dist').textContent !== ds) $('dist').textContent = ds;
  // vị trí hiển thị trên bản đồ trượt mượt tới điểm GPS mới
  const A = S.last;
  if (!A) S.dp = null;
  else if (!S.dp) S.dp = { lat: A.lat, lon: A.lon };
  else {
    const r = hav(S.dp, A);
    if (r > .01) { const m = Math.min(r, Math.max(S.v, r) * fd) / r; S.dp.lat += (A.lat - S.dp.lat) * m; S.dp.lon += (A.lon - S.dp.lon) * m; }
  }
  while (kmh > S.gm * .97 && S.gm < 480) { S.gm *= 2; labels(); }
  const f = Math.min(1, kmh / S.gm), a = -135 + f * 270;
  $('needle').setAttribute('transform', `rotate(${a.toFixed(2)} 100 100)`);
  $('wedge').setAttribute('d', f < .003 ? 'M0 0' : `M100 100L${pt(-135, 110)}A110 110 0 ${f * 270 > 180 ? 1 : 0} 1 ${pt(a, 110)}Z`);
  $('spd').textContent = kmh < 10 ? kmh.toFixed(1) : Math.round(kmh);
  document.documentElement.style.setProperty('--spd', Math.min(1, kmh / 40).toFixed(2));
  const t = S.v > 1 && S.gh != null ? S.gh : (S.cmp != null ? S.cmp : (S.gh != null ? S.gh : S.h));
  S.h = (S.h + ((t - S.h + 540) % 360 - 180) * (1 - Math.exp(-fd / .12)) + 360) % 360;
  $('hd').textContent = Math.round(S.h) + '°' + DIR[Math.round(S.h / 45) % 8];
  drawMap();
  requestAnimationFrame(loop);
}
function stats() {
  const n = Date.now(), dt = S.lt ? n - S.lt : 0; S.lt = n;
  if (S.on && !S.paused) S.t += Math.min(dt, 2000);
  $('time').textContent = fmt(S.t);
  $('max').textContent = Math.round(S.max);
  $('avg').textContent = S.t > 3000 ? (S.dist / (S.t / 1000) * 3.6).toFixed(1) : '0.0';
  if (S.on && !S.dm && S.fixAt && n - S.fixAt > 6000) setGps(null, 1);
}

/* ---------- GPS ---------- */
function setGps(a, lost) {
  const e = $('gps'), t = $('gpsTxt');
  if (lost || a == null) { e.className = 'pill bad'; t.textContent = lost ? 'Mất tín hiệu GPS' : 'Đang tìm GPS…'; return; }
  e.className = 'pill ' + (a <= 12 ? 'good' : a <= 30 ? 'mid' : 'bad');
  t.textContent = (S.dm ? 'Demo' : a <= 12 ? 'GPS tốt' : a <= 30 ? 'GPS khá' : 'GPS yếu') + ' · ±' + Math.round(a) + ' m';
}
function fix(p) {
  S.fixAt = Date.now(); setGps(p.acc);
  const Z = SENS[S.sl];
  if (!S.on || S.paused || p.acc > Z.acc) return;        // bỏ qua tín hiệu quá yếu
  if (p.hd != null && !isNaN(p.hd)) S.gh = p.hd;
  const L = S.last;
  if (!L) { S.last = p; S.pts.push([p.lat, p.lon]); return; }
  const dt = (p.ts - L.ts) / 1000; if (dt <= 0) return;
  const d = hav(L, p), rep = p.spd != null && !isNaN(p.spd), th = Math.max(Z.lo, Math.min(p.acc * Z.k, Z.hi));
  let v = rep ? p.spd : d / dt, step = 0;
  if (rep) {
    if (v >= .7 || (v >= Z.mv && d >= th * .5)) step = v * Math.min(dt, 3);
    else if (d >= Math.max(th * 4, p.acc * 1.2, 3)) { step = d; v = d / dt; }
  } else if (d >= th) step = d;
  S.gAt = Date.now(); S.gAcc = p.acc;
  if (!step) {                                           // GPS báo đứng yên
    S.gv = 0; if (dt > 2) S.last = Object.assign({}, L, { ts: p.ts });
    if (performance.now() - S.ls > 3000) S.pd = S.nst = 0;
    return;
  }
  if (v > 90) return;                                    // bỏ qua điểm nhảy bất thường
  if (S.pd > 0) {                                        // đã đếm bước chân: đối chiếu & hiệu chỉnh độ dài bước theo GPS
    if (p.acc <= 25) {
      S.dist += step - S.pd;
      if (S.nst >= 3 && v >= .7) {
        S.stride = Math.min(1.6, Math.max(.4, S.stride + (step / S.nst - S.stride) * .25));
        try { localStorage.setItem('stride', S.stride.toFixed(3)); } catch (e) {}
      }
    }
  } else S.dist += step;                                 // chạy xe/đạp: không có bước chân, dùng GPS
  S.pd = S.nst = 0;
  S.gv = S.gv > 0 ? S.gv + (v - S.gv) * Z.a : v;
  S.last = p; S.pts.push([p.lat, p.lon]);
}
/* Cảm biến chuyển động (đếm bước chân) — phản ứng tức thì, ghép với GPS như app Strava */
function motion(e) {
  const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
  const m = Math.hypot(a.x, a.y, a.z), n = performance.now(), Z = SENS[S.sl];
  S.g += (m - S.g) * .02; S.sd += ((m - S.g) - S.sd) * .35;
  if (S.sd > Z.st && !S.up && n - S.ls > 250) { S.up = 1; stepAt(n); }
  else if (S.sd < Z.st * .35) S.up = 0;
}
function stepAt(n) {
  const dt = n - S.ls; S.ls = n;
  if (dt > 1400) { S.ints = []; S.walk = 0; return; }
  S.ints.push(dt); if (S.ints.length > 4) S.ints.shift();
  if (S.ints.length < 2 || !S.on || S.paused) return;     // cần ≥3 bước liên tiếp mới coi là đang đi
  const avg = S.ints.reduce((x, y) => x + y) / S.ints.length, k = S.walk ? 1 : 3;
  S.walk = 1; S.sv = Math.min(12, S.stride * 1000 / avg); S.sAt = Date.now();
  S.dist += k * S.stride; S.pd += k * S.stride; S.nst += k;
}
function ori(e) {
  let h = e.webkitCompassHeading;
  if (h == null && e.absolute && e.alpha != null) h = 360 - e.alpha;
  if (h != null && !isNaN(h)) S.cmp = h;
}
async function wl() { try { await navigator.wakeLock.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.on) wl(); });

function startDemo() {
  let la = 21.0278, lo = 105.8342, h = 40, i = 0;
  S.dm = setInterval(() => {
    i++; const v = 6 + 3 * Math.sin(i / 8); h += 10 * Math.sin(i / 6);
    la += v * Math.cos(h * R2) / 110574; lo += v * Math.sin(h * R2) / (111320 * Math.cos(la * R2));
    fix({ lat: la, lon: lo, acc: 4, spd: v, hd: (h + 360) % 360, ts: Date.now() });
  }, 1000);
}
function begin(fs, demo) {
  S.on = 1; $('start').classList.add('hidden');
  if (fs) enter();
  try { const r = DeviceOrientationEvent.requestPermission && DeviceOrientationEvent.requestPermission(); if (r && r.catch) r.catch(() => {}); } catch (e) {}
  try { const r = DeviceMotionEvent.requestPermission && DeviceMotionEvent.requestPermission(); if (r && r.catch) r.catch(() => {}); } catch (e) {}
  addEventListener('devicemotion', motion);
  addEventListener('deviceorientationabsolute', ori); addEventListener('deviceorientation', ori);
  wl();
  if (demo) { startDemo(); return; }
  if (!window.isSecureContext || !navigator.geolocation) {
    dlg('Không dùng được GPS', 'Hãy mở trang bằng liên kết https:// (ví dụ GitHub Pages) trên trình duyệt có hỗ trợ định vị.', 'Đã hiểu'); return;
  }
  setGps(null);
  S.w = navigator.geolocation.watchPosition(
    p => fix({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, spd: p.coords.speed, hd: p.coords.heading, ts: p.timestamp }),
    e => {
      if (e.code === 1) dlg('Chưa có quyền vị trí', 'Hãy bật GPS (Vị trí) trên thiết bị, cho phép trình duyệt truy cập vị trí rồi tải lại trang.', 'Đã hiểu');
      else setGps(null);
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
  );
}

/* ---------- Toàn màn hình ---------- */
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
function enter() {
  const e = document.documentElement, f = e.requestFullscreen || e.webkitRequestFullscreen;
  if (!f) { document.body.classList.add('fs'); return; }
  try { const r = f.call(e); if (r && r.catch) r.catch(() => document.body.classList.add('fs')); }
  catch (x) { document.body.classList.add('fs'); }
}
function leave() {
  document.body.classList.remove('fs');
  const f = document.exitFullscreen || document.webkitExitFullscreen;
  if (fsEl() && f) f.call(document);
}
['fullscreenchange', 'webkitfullscreenchange'].forEach(n => document.addEventListener(n, () => document.body.classList.toggle('fs', !!fsEl())));

/* ---------- Hộp thoại ---------- */
function dlg(t, m, ok, fn, cancel) {
  $('dt').textContent = t; $('dm').textContent = m; $('dok').textContent = ok;
  $('dno').classList.toggle('hidden', !cancel); $('msg').classList.remove('hidden');
  $('dok').onclick = () => { $('msg').classList.add('hidden'); if (fn) fn(); };
  $('dno').onclick = () => $('msg').classList.add('hidden');
}

/* ---------- Nút điều khiển ---------- */
function pauseUI() {
  $('bPause').innerHTML = S.paused ? '<i class="fa-solid fa-play"></i> Tiếp tục' : '<i class="fa-solid fa-pause"></i> Tạm dừng';
}
function reset() {
  S.dist = S.dd = S.t = S.max = S.tv = S.v = S.gv = S.sv = S.pd = S.nst = S.walk = 0; S.ints = []; S.pts = []; S.last = S.dp = null; S.paused = 0; S.sc = 0; S.gm = 60;
  labels(); pauseUI();
}
try { const q = localStorage.getItem('sens'); if (q === '0' || q === '1' || q === '2') S.sl = +q; } catch (e) {}
try { const sg = parseFloat(localStorage.getItem('stride')); if (sg >= .4 && sg <= 1.6) S.stride = sg; } catch (e) {}
function sensUI() { $('sensTxt').textContent = 'Độ nhạy: ' + SENS[S.sl].n; }
$('bSens').onclick = () => { S.sl = (S.sl + 1) % 3; try { localStorage.setItem('sens', S.sl); } catch (e) {} sensUI(); };
$('bStartFs').onclick = () => begin(1);
$('bStart').onclick = () => begin(0);
$('bDemo').onclick = () => begin(0, 1);
$('bEnter').onclick = enter;
$('bExit').onclick = leave;
$('bPause').onclick = () => { S.paused = !S.paused; S.tv = S.gv = S.sv = S.pd = S.nst = 0; if (!S.paused) S.last = null; pauseUI(); };
$('bReset').onclick = () => dlg('Làm lại từ đầu?', 'Quãng đường, thời gian và lộ trình sẽ được xóa.', 'Làm lại', reset, 1);

/* ---------- Ảnh tải xuống / chia sẻ ---------- */
function card() {
  return new Promise(res => {
    const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'), P = S.pts, SF = '"Be Vietnam Pro",system-ui,sans-serif', DF = 'italic 800 {n}px "Exo 2","Arial Black",sans-serif';
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#0f2a3d'); g.addColorStop(1, '#06090f');
    x.fillStyle = g; x.fillRect(0, 0, W, H); x.textAlign = 'center';
    x.fillStyle = '#8fa3b5'; x.font = '600 38px ' + SF; x.fillText(new Date().toLocaleString('vi-VN'), W / 2, 100);
    if (P.length > 1) {
      const c0 = Math.cos(P[0][0] * R2), Q = P.map(p => [(p[1] - P[0][1]) * c0, -(p[0] - P[0][0])]);
      const xs = Q.map(q => q[0]), ys = Q.map(q => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
      const sw = Math.max(...xs) - x0 || 1e-9, sh = Math.max(...ys) - y0 || 1e-9, s = Math.min(840 / sw, 520 / sh);
      const ox = (W - sw * s) / 2 - x0 * s, oy = 170 + (560 - sh * s) / 2 - y0 * s;
      x.save(); x.lineJoin = x.lineCap = 'round'; x.lineWidth = 12; x.strokeStyle = '#22e58a'; x.shadowColor = '#22e58a'; x.shadowBlur = 24;
      x.beginPath(); Q.forEach((q, i) => i ? x.lineTo(ox + q[0] * s, oy + q[1] * s) : x.moveTo(ox + q[0] * s, oy + q[1] * s)); x.stroke(); x.restore();
      const e = Q[Q.length - 1];
      x.fillStyle = '#fff'; x.beginPath(); x.arc(ox + Q[0][0] * s, oy + Q[0][1] * s, 14, 0, 7); x.fill();
      x.fillStyle = '#2f8cff'; x.beginPath(); x.arc(ox + e[0] * s, oy + e[1] * s, 18, 0, 7); x.fill();
    } else { x.fillStyle = '#8fa3b5'; x.font = '600 40px ' + SF; x.fillText('Chưa có lộ trình', W / 2, 450); }
    x.fillStyle = '#8fa3b5'; x.font = '600 42px ' + SF; x.fillText('Tổng quãng đường', W / 2, 830);
    x.fillStyle = '#fff'; x.font = DF.replace('{n}', 200); x.fillText(S.dist.toFixed(2) + ' M', W / 2, 1010);
    const avg = S.t > 3000 ? (S.dist / (S.t / 1000) * 3.6).toFixed(1) : '0.0';
    [['Tốc độ tối đa', Math.round(S.max) + ' km/h'], ['Trung bình', avg + ' km/h'], ['Thời gian', fmt(S.t)]].forEach((r, i) => {
      const cx = 200 + i * 340;
      x.fillStyle = '#8fa3b5'; x.font = '600 30px ' + SF; x.fillText(r[0], cx, 1150);
      x.fillStyle = '#22e58a'; x.font = DF.replace('{n}', 52); x.fillText(r[1], cx, 1220);
    });
    c.toBlob(res, 'image/png');
  });
}
$('bDl').onclick = async () => {
  const b = await card(), a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = 'gps-' + Date.now() + '.png';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
};
$('bSh').onclick = async () => {
  const b = await card(), f = new File([b], 'gps.png', { type: 'image/png' });
  const d = { files: [f], title: 'Quãng đường GPS', text: 'Mình vừa đi ' + S.dist.toFixed(0) + ' m!' };
  try {
    if (navigator.canShare && navigator.canShare(d)) await navigator.share(d);
    else if (navigator.share) await navigator.share({ title: d.title, text: d.text });
    else $('bDl').click();
  } catch (e) { if (e.name !== 'AbortError') $('bDl').click(); }
};

build(); pauseUI(); sensUI(); setInterval(stats, 250); requestAnimationFrame(loop);
