(() => {
'use strict';
const $ = i => document.getElementById(i);
const E = {};
['speed','dist','time','max','startPt','status','arc','bStart','bPause','bReset','bFinish','result','preview','bDown','bShare','hist'].forEach(i => E[i] = $(i));
const TH = 0.2, MOVE = 0.45, CIRC = 565.5;
const MSG = {
  idle: ['Nhấn Bắt đầu, giữ yên máy 1 giây rồi di chuyển.', ''],
  calibrating: ['📍 Đang lưu điểm xuất phát, hãy giữ yên máy...', 'warn'],
  armed: ['✅ Đã lưu điểm xuất phát. Hãy nhích lên một chút!', 'ok'],
  running: ['🏃 Đang đo tốc độ và quãng đường...', 'ok'],
  paused: ['⏸️ Đã tạm dừng. Nhấn Tiếp tục để đo tiếp.', 'warn'],
  finished: ['🏁 Đã kết thúc và lưu kết quả.', 'ok']
};
const fresh = () => ({ state:'idle', v:[0,0,0], lp:[0,0,0], bias:[0,0,0], g:null, dist:0, max:0, elapsed:0, lastT:0, still:0, calStart:0, calN:0, calSum:[0,0,0], sensor:false, spd:0 });
let S = fresh(), shown = '', lastBlob = null, lastRes = null, lock = null, listening = false, tickT = performance.now();

const pad = n => String(n).padStart(2, '0');
const fmt = s => pad(Math.floor(s / 60)) + ':' + pad(Math.floor(s % 60));
const say = (t, c = '') => { E.status.textContent = t; E.status.className = 'status ' + c; };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const listen = on => {
  if (on && !listening) window.addEventListener('devicemotion', onMotion);
  if (!on && listening) window.removeEventListener('devicemotion', onMotion);
  listening = on;
};
const keepAwake = async on => {
  try {
    if (on && navigator.wakeLock) lock = await navigator.wakeLock.request('screen');
    else if (lock) { await lock.release(); lock = null; }
  } catch (e) {}
};

function onMotion(e) {
  const st = S.state;
  if (st === 'idle' || st === 'paused' || st === 'finished') return;
  let x, y, z;
  const a = e.acceleration, q = e.accelerationIncludingGravity;
  if (a && a.x != null) { x = a.x; y = a.y; z = a.z; }
  else if (q && q.x != null) {
    const r = [q.x, q.y, q.z];
    S.g = S.g ? S.g.map((g, i) => g * 0.92 + r[i] * 0.08) : r;
    x = r[0] - S.g[0]; y = r[1] - S.g[1]; z = r[2] - S.g[2];
  } else return;
  S.sensor = true;
  const now = performance.now(), dt = S.lastT ? (now - S.lastT) / 1000 : 0;
  S.lastT = now;
  if (dt <= 0 || dt > 0.25) return;
  if (st === 'calibrating') {
    S.calSum[0] += x; S.calSum[1] += y; S.calSum[2] += z; S.calN++;
    if (now - S.calStart > 1200 && S.calN >= 10) {
      S.bias = S.calSum.map(s => s / S.calN);
      S.state = 'armed';
      const t = new Date();
      E.startPt.textContent = pad(t.getHours()) + ':' + pad(t.getMinutes()) + ':' + pad(t.getSeconds());
      save('mt_start', { t: t.toISOString(), m: 0 });
    }
    return;
  }
  const r = [x - S.bias[0], y - S.bias[1], z - S.bias[2]];
  S.lp = S.lp.map((p, i) => p * 0.65 + r[i] * 0.35);
  const m = Math.hypot(S.lp[0], S.lp[1], S.lp[2]);
  if (S.state === 'armed' && m > MOVE) S.state = 'running';
  if (m < (S.state === 'armed' ? MOVE : TH)) {
    S.still += dt;
    if (S.still > 0.6) S.v = [0, 0, 0];
  } else {
    S.still = 0;
    S.v = S.v.map((v, i) => v + S.lp[i] * dt);
  }
  S.v = S.v.map(v => v * 0.9995);
  S.spd = Math.min(Math.hypot(S.v[0], S.v[1], S.v[2]), 50);
  if (S.state === 'running') { S.dist += S.spd * dt; S.max = Math.max(S.max, S.spd * 3.6); }
}

function render() {
  const k = S.state, kmh = k === 'running' ? S.spd * 3.6 : 0;
  E.speed.textContent = kmh.toFixed(1);
  E.dist.textContent = S.dist.toFixed(1);
  E.time.textContent = fmt(S.elapsed);
  E.max.textContent = S.max.toFixed(1);
  const mx = kmh <= 8 ? 10 : kmh <= 25 ? 30 : 60;
  E.arc.style.strokeDashoffset = CIRC * (1 - Math.min(kmh / mx, 1));
  document.body.classList.toggle('run', k === 'running');
  E.bStart.disabled = !(k === 'idle' || k === 'finished');
  E.bPause.disabled = !(k === 'armed' || k === 'running' || k === 'paused');
  E.bPause.textContent = k === 'paused' ? '▶️ Tiếp tục' : '⏸️ Tạm dừng';
  E.bFinish.disabled = !(k === 'running' || k === 'paused');
  if (shown !== k) { shown = k; say(MSG[k][0], MSG[k][1]); }
}

async function start() {
  if (!window.isSecureContext) return say('❌ Cần mở trang bằng https (GitHub Pages) để dùng cảm biến.', 'bad');
  if (!('DeviceMotionEvent' in window)) return say('❌ Thiết bị này không có cảm biến chuyển động.', 'bad');
  try {
    const D = window.DeviceMotionEvent;
    if (typeof D.requestPermission === 'function' && (await D.requestPermission()) !== 'granted') throw 0;
  } catch (e) { return say('❌ Bạn cần cho phép truy cập cảm biến chuyển động.', 'bad'); }
  resetAll();
  S.state = 'calibrating'; S.calStart = performance.now();
  listen(true); keepAwake(true); render();
  setTimeout(() => {
    if (S.state === 'calibrating' && !S.sensor) { stopAll(); say('❌ Không nhận được dữ liệu cảm biến. Hãy dùng điện thoại và cho phép cảm biến trong cài đặt trình duyệt.', 'bad'); }
  }, 2500);
}

function stopAll() { listen(false); keepAwake(false); S.state = 'idle'; shown = ''; render(); }
function resetAll() {
  listen(false); keepAwake(false);
  S = fresh(); shown = '';
  E.startPt.textContent = '--:--:--';
  E.result.hidden = true;
  render();
}

function pause() {
  if (S.state === 'paused') { S.state = S.dist > 0 || S.max > 0 ? 'running' : 'armed'; S.lastT = 0; S.lp = [0, 0, 0]; S.v = [0, 0, 0]; }
  else { S.state = 'paused'; S.v = [0, 0, 0]; S.spd = 0; }
  render();
}

async function finish() {
  S.state = 'finished'; S.spd = 0;
  listen(false); keepAwake(false);
  lastRes = { dist: S.dist, avg: S.elapsed > 0 ? S.dist / S.elapsed * 3.6 : 0, max: S.max, time: S.elapsed, at: new Date().toISOString() };
  const h = load('mt_hist', []); h.unshift(lastRes); save('mt_hist', h.slice(0, 5));
  drawHist(); render();
  lastBlob = await makeImage(lastRes);
  if (E.preview.src) URL.revokeObjectURL(E.preview.src);
  E.preview.src = URL.createObjectURL(lastBlob);
  E.result.hidden = false;
  E.result.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function drawHist() {
  const h = load('mt_hist', []);
  E.hist.textContent = '';
  if (!h.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'Chưa có lần đo nào. Nhấn Bắt đầu để thử.'; E.hist.append(li); return; }
  h.forEach(r => {
    const d = new Date(r.at), li = document.createElement('li');
    li.textContent = `📏 ${r.dist.toFixed(1)} m   ⚡ ${r.avg.toFixed(1)} km/h   ⏱️ ${fmt(r.time)}   🗓️ ${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    E.hist.append(li);
  });
}

function rr(x, px, py, w, h, r) {
  x.beginPath(); x.moveTo(px + r, py);
  x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath(); x.fill();
}
function makeImage(r) {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
  const x = c.getContext('2d'), F = '"Be Vietnam Pro",system-ui,sans-serif';
  const g = x.createLinearGradient(0, 0, 1080, 1350); g.addColorStop(0, '#2457ff'); g.addColorStop(1, '#0c2440');
  x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
  x.fillStyle = '#ffb703'; x.beginPath(); x.arc(980, 120, 160, 0, 7); x.fill();
  x.fillStyle = '#fff'; x.textAlign = 'left'; x.font = `800 64px ${F}`; x.fillText('🏁 Kết quả chuyển động', 90, 170);
  const rows = [['📏', 'Quãng đường', r.dist.toFixed(1) + ' m'], ['⚡', 'Tốc độ trung bình', r.avg.toFixed(1) + ' km/h'], ['🏆', 'Tốc độ cao nhất', r.max.toFixed(1) + ' km/h'], ['⏱️', 'Thời gian', fmt(r.time)]];
  rows.forEach((w, i) => {
    const y = 260 + i * 220;
    x.fillStyle = 'rgba(255,255,255,.16)'; rr(x, 90, y, 900, 190, 40);
    x.fillStyle = '#fff'; x.font = `64px ${F}`; x.fillText(w[0], 130, y + 118);
    x.font = `500 34px ${F}`; x.fillStyle = '#cfe0ff'; x.fillText(w[1], 250, y + 72);
    x.font = `800 70px ${F}`; x.fillStyle = '#fff'; x.fillText(w[2], 250, y + 150);
  });
  const d = new Date(r.at);
  x.font = `500 32px ${F}`; x.fillStyle = '#cfe0ff'; x.textAlign = 'center';
  x.fillText(`${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}  ${pad(d.getHours())}:${pad(d.getMinutes())}`, 540, 1210);
  x.fillText('Đo bằng cảm biến, không GPS', 540, 1260);
  return new Promise(res => c.toBlob(res, 'image/png'));
}

function download() {
  if (!lastBlob) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(lastBlob); a.download = 'ket-qua-chuyen-dong.png';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function share() {
  if (!lastBlob) return;
  const f = new File([lastBlob], 'ket-qua-chuyen-dong.png', { type: 'image/png' });
  const text = `Mình vừa đi ${lastRes.dist.toFixed(1)} m, trung bình ${lastRes.avg.toFixed(1)} km/h, cao nhất ${lastRes.max.toFixed(1)} km/h.`;
  try {
    if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: 'Kết quả chuyển động', text }); return; }
    if (navigator.share) { await navigator.share({ title: 'Kết quả chuyển động', text }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  download();
  say('📥 Trình duyệt không hỗ trợ chia sẻ, ảnh đã được tải xuống.', 'warn');
}

E.bStart.onclick = start;
E.bPause.onclick = pause;
E.bFinish.onclick = finish;
E.bReset.onclick = resetAll;
E.bDown.onclick = download;
E.bShare.onclick = share;
document.addEventListener('visibilitychange', () => { if (!document.hidden && listening) keepAwake(true); });
setInterval(() => {
  const n = performance.now(), d = (n - tickT) / 1000; tickT = n;
  if (S.state === 'running') S.elapsed += d;
  render();
}, 100);
drawHist(); render();
})();
