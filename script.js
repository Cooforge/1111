(() => {
  'use strict';

  /* =====================================================
     Tiện ích và lưu trữ (có bắt lỗi, chạy được cả khi
     trình duyệt chặn localStorage)
     ===================================================== */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const root = document.documentElement;

  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem('msd.' + key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (_) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem('msd.' + key, JSON.stringify(value)); } catch (_) { /* bỏ qua */ }
    }
  };

  const isTouch = (() => {
    try { return window.matchMedia('(pointer: coarse)').matches; } catch (_) { return false; }
  })();

  /* =====================================================
     Cài đặt
     ===================================================== */
  const MODES = ['always', 'hold', 'timed'];
  const DEFAULTS = {
    mode: isTouch ? 'hold' : 'always',
    timer: 10,
    holdMs: 3000,
    blur: true,
    leave: false,
    clip: true,
    wm: true,
    noCopy: true
  };
  const settings = Object.assign({}, DEFAULTS, store.get('settings', {}));
  if (!MODES.includes(settings.mode)) settings.mode = DEFAULTS.mode;
  settings.timer = Number(settings.timer);
  settings.holdMs = Number(settings.holdMs);
  if (![5, 10, 30, 60].includes(settings.timer)) settings.timer = 10;
  if (![1500, 3000, 5000, 10000].includes(settings.holdMs)) settings.holdMs = 3000;
  const save = () => store.set('settings', settings);

  const HINTS = {
    always: 'Nội dung luôn hiện, chỉ bị làm đen khi phát hiện chụp màn hình, in hoặc chuyển cửa sổ. Bạn có thể sửa ghi chú ở chế độ này.',
    hold: 'Chỉ thấy nội dung khi đang chạm giữ, thả tay là ẩn ngay. Nên dùng trên điện thoại vì điện thoại không báo được việc chụp màn hình.',
    timed: 'Chạm để xem, nội dung tự ẩn sau số giây bạn chọn.'
  };
  const MODE_NAMES = { always: 'Luôn hiện', hold: 'Giữ để xem', timed: 'Tự ẩn' };

  const REASONS = {
    printscreen: { icon: 'camera',   text: 'Phát hiện phím PrintScreen' },
    combo:       { icon: 'keyboard', text: 'Phát hiện tổ hợp phím có thể là chụp màn hình' },
    print:       { icon: 'printer',  text: 'Phát hiện lệnh in hoặc lưu trang' },
    blur:        { icon: 'window',   text: 'Cửa sổ mất tiêu điểm, có thể đang chụp màn hình' },
    hidden:      { icon: 'window',   text: 'Trang bị ẩn hoặc chuyển tab' },
    leave:       { icon: 'pointer',  text: 'Con trỏ rời khỏi cửa sổ' },
    test:        { icon: 'bolt',     text: 'Chạy thử màn hình đen' },
    manual:      { icon: 'lock',     text: 'Bạn đã khóa màn hình' }
  };

  /* =====================================================
     Phần tử giao diện
     ===================================================== */
  const el = {
    blackout: $('#blackout'), boReason: $('#boReason'), boUnlock: $('#boUnlock'),
    statusText: $('#statusText'), touchNote: $('#touchNote'),
    stBlocked: $('#stBlocked'), stDevice: $('#stDevice'), stMode: $('#stMode'),
    vault: $('#vault'), note: $('#note'), noteCount: $('#noteCount'),
    cover: $('#cover'), coverTitle: $('#coverTitle'), coverHint: $('#coverHint'),
    vaultState: $('#vaultState'), wm: $('#wm'),
    modeBtns: $$('.seg button'), modeHint: $('#modeHint'),
    timerRow: $('#timerRow'), timer: $('#timer'), holdMs: $('#holdMs'),
    btnTest: $('#btnTest'), btnLock: $('#btnLock'),
    log: $('#log'), logEmpty: $('#logEmpty'), btnClearLog: $('#btnClearLog')
  };

  /* =====================================================
     Màn hình đen toàn trang
     Mỗi lý do (key) là một "khóa". Chỉ cần còn một khóa là
     màn hình vẫn đen.
     ===================================================== */
  const locks = new Map(); // key -> id của bộ đếm giờ (hoặc null nếu giữ đến khi nhả)
  let blocked = Number(store.get('blocked', 0)) || 0;
  const savedLog = store.get('log', []);
  const log = Array.isArray(savedLog) ? savedLog : [];

  function applyLock() {
    const on = locks.size > 0;
    root.classList.toggle('is-locked', on);
    root.classList.toggle('lock-manual', locks.has('manual'));
    el.blackout.setAttribute('aria-hidden', on ? 'false' : 'true');
    el.statusText.textContent = on ? 'Đang làm đen' : 'Đang bảo vệ';
    const last = Array.from(locks.keys()).pop();
    if (last && REASONS[last]) el.boReason.textContent = REASONS[last].text;
  }

  function lock(key, holdMs) {
    clearTimeout(locks.get(key));
    const timer = holdMs > 0 ? setTimeout(() => unlock(key), holdMs) : null;
    locks.set(key, timer);
    applyLock();
  }

  function unlock(key) {
    if (!locks.has(key)) return;
    clearTimeout(locks.get(key));
    locks.delete(key);
    applyLock();
  }

  // Nhả khóa sau một khoảng trễ ngắn để không lộ nội dung quá sớm
  function release(key, delay) {
    if (!locks.has(key)) return;
    clearTimeout(locks.get(key));
    locks.set(key, setTimeout(() => unlock(key), delay));
  }

  function trigger(key, holdMs, opts) {
    const o = opts || {};
    let count = o.count !== false && !locks.has(key);
    if (key === 'hidden' && locks.has('blur')) count = false; // chuyển tab bắn cả blur lẫn hidden
    if (count) {
      blocked += 1;
      store.set('blocked', blocked);
      addLog(key);
      renderStats();
    }
    lock(key, holdMs);
    if (settings.mode !== 'always') setReveal(false);
  }

  /* =====================================================
     Nhật ký
     ===================================================== */
  function addLog(key) {
    log.unshift({ k: key, t: Date.now() });
    if (log.length > 30) log.length = 30;
    store.set('log', log);
    renderLog();
  }

  function fmtTime(ts) {
    try {
      return new Date(ts).toLocaleString('vi-VN', {
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        day: '2-digit', month: '2-digit'
      });
    } catch (_) { return new Date(ts).toString(); }
  }

  function renderLog() {
    el.log.textContent = '';
    el.logEmpty.hidden = log.length > 0;
    log.forEach((item) => {
      const meta = REASONS[item && item.k];
      if (!meta) return;
      const li = document.createElement('li');
      li.innerHTML =
        '<svg class="ic"><use href="#i-' + meta.icon + '"/></svg>' +
        '<span class="lt">' + meta.text + '</span>' +
        '<time></time>';
      li.querySelector('time').textContent = fmtTime(item.t);
      el.log.appendChild(li);
    });
  }

  function renderStats() {
    el.stBlocked.textContent = String(blocked);
    el.stDevice.textContent = isTouch ? 'Điện thoại' : 'Máy tính';
    el.stMode.textContent = MODE_NAMES[settings.mode];
  }

  /* =====================================================
     Ghi đè clipboard (thay ảnh vừa chụp bằng chữ)
     ===================================================== */
  function wipeClipboard() {
    const text = 'Nội dung đã được bảo vệ quyền riêng tư.';
    const fallback = () => {
      const active = document.activeElement;
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (_) { /* bỏ qua */ }
      try { if (active && active.focus) active.focus(); } catch (_) { /* bỏ qua */ }
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(fallback);
      } else {
        fallback();
      }
    } catch (_) { fallback(); }
  }

  /* =====================================================
     Phát hiện: phím tắt
     ===================================================== */
  function onKey(e) {
    const k = e.key || '';

    if (k === 'Escape' && locks.has('manual')) {
      unlock('manual');
      return;
    }

    // PrintScreen (Windows chỉ báo ở keyup, nên nghe cả hai)
    if (k === 'PrintScreen' || e.code === 'PrintScreen' || e.keyCode === 44) {
      trigger('printscreen', settings.holdMs);
      if (settings.clip) {
        wipeClipboard();
        setTimeout(wipeClipboard, 250);
        setTimeout(wipeClipboard, 900);
      }
      return;
    }

    // Win+Shift+S (Windows) và Cmd+Shift+3/4/5 (macOS): hệ điều hành có thể
    // nuốt phím cuối, nên làm đen ngay khi đang giữ Meta + Shift
    if (e.metaKey && e.shiftKey) {
      trigger('combo', Math.max(settings.holdMs, 2000));
      return;
    }

    // In / lưu trang
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
      const low = k.toLowerCase();
      if (low === 'p' || low === 's') {
        e.preventDefault();
        trigger('print', settings.holdMs);
      }
    }
  }
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKey, true);

  /* =====================================================
     Phát hiện: mất tiêu điểm, chuyển tab, con trỏ rời, in
     ===================================================== */
  window.addEventListener('blur', () => { if (settings.blur) trigger('blur', 0); });
  window.addEventListener('focus', () => release('blur', 450));

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (settings.blur) trigger('hidden', 0);
    } else {
      release('hidden', 450);
    }
  });
  window.addEventListener('pagehide', () => { if (settings.blur) lock('hidden', 0); });
  window.addEventListener('pageshow', () => release('hidden', 450));

  document.addEventListener('mouseout', (e) => {
    if (settings.leave && !isTouch && !e.relatedTarget) trigger('leave', 0);
  });
  document.addEventListener('mouseover', () => { if (locks.has('leave')) release('leave', 150); });

  window.addEventListener('beforeprint', () => trigger('print', 0));
  window.addEventListener('afterprint', () => release('print', 400));

  // Lớp phủ đen: chặn menu chuột phải; chạm vào khi trang đã có tiêu điểm thì nhả khóa kẹt
  el.blackout.addEventListener('contextmenu', (e) => e.preventDefault());
  el.blackout.addEventListener('pointerdown', () => {
    if (document.visibilityState === 'visible' && document.hasFocus()) {
      release('blur', 0);
      release('leave', 0);
    }
  });
  el.boUnlock.addEventListener('click', () => unlock('manual'));

  /* =====================================================
     Khu vực riêng tư: Luôn hiện / Giữ để xem / Tự ẩn
     ===================================================== */
  let revealed = settings.mode === 'always';
  let autoHide = null;
  let tick = null;
  let deadline = 0;

  function setReveal(on, withTimer) {
    clearTimeout(autoHide);
    clearInterval(tick);
    autoHide = null;
    tick = null;
    deadline = 0;
    revealed = !!on;
    if (revealed && withTimer && settings.mode === 'timed') {
      deadline = Date.now() + settings.timer * 1000;
      autoHide = setTimeout(() => setReveal(false), settings.timer * 1000);
      tick = setInterval(renderVault, 250);
    }
    renderVault();
  }

  function renderVault() {
    const mode = settings.mode;
    const shown = mode === 'always' || revealed;
    el.vault.dataset.mode = mode;
    el.vault.classList.toggle('is-covered', !shown);
    el.note.readOnly = mode !== 'always';

    let state = 'Đang hiện';
    if (!shown) state = 'Đang ẩn';
    else if (mode === 'timed' && deadline) state = 'Đang hiện · ' + Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) + 's';
    else if (mode === 'hold') state = 'Đang giữ';
    el.vaultState.textContent = state;

    el.coverTitle.textContent = mode === 'hold' ? 'Chạm và giữ để xem' : 'Chạm để xem';
    el.coverHint.textContent = mode === 'hold'
      ? 'Thả tay ra là nội dung ẩn lại ngay'
      : 'Tự ẩn sau ' + settings.timer + ' giây';
  }

  function setMode(mode) {
    if (!MODES.includes(mode)) return;
    settings.mode = mode;
    save();
    el.modeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
    el.timerRow.hidden = mode !== 'timed';
    el.modeHint.textContent = HINTS[mode];
    setReveal(mode === 'always');
    renderStats();
  }

  el.modeBtns.forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));

  // Chạm giữ (chuột, cảm ứng, bàn phím)
  const endHold = () => { if (settings.mode === 'hold' && revealed) setReveal(false); };
  el.cover.addEventListener('pointerdown', (e) => {
    if (settings.mode !== 'hold') return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    try { el.cover.setPointerCapture(e.pointerId); } catch (_) { /* bỏ qua */ }
    setReveal(true);
  });
  el.cover.addEventListener('pointerup', endHold);
  el.cover.addEventListener('pointercancel', endHold);
  el.cover.addEventListener('lostpointercapture', endHold);
  el.cover.addEventListener('click', () => { if (settings.mode === 'timed') setReveal(true, true); });
  el.cover.addEventListener('contextmenu', (e) => e.preventDefault());
  el.cover.addEventListener('keydown', (e) => {
    if (e.repeat || (e.key !== ' ' && e.key !== 'Enter')) return;
    e.preventDefault();
    if (settings.mode === 'hold') setReveal(true);
    else if (settings.mode === 'timed') setReveal(true, true);
  });
  el.cover.addEventListener('keyup', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && settings.mode === 'hold') setReveal(false);
  });

  // Chặn sao chép / chuột phải / kéo thả trong khu vực riêng tư
  ['copy', 'cut', 'dragstart', 'contextmenu'].forEach((type) => {
    el.vault.addEventListener(type, (e) => { if (settings.noCopy) e.preventDefault(); });
  });

  /* =====================================================
     Ghi chú riêng tư (chỉ lưu trong trình duyệt)
     ===================================================== */
  const SAMPLE =
    'Ghi chú riêng tư (mẫu)\n\n' +
    '• Mật khẩu Wi-Fi nhà: ********\n' +
    '• Mã PIN thẻ: ****\n' +
    '• Việc cần nhớ: đổi mật khẩu email trước thứ Sáu.\n\n' +
    'Xóa nội dung mẫu này và dán thông tin riêng tư của bạn vào đây. Mọi thứ chỉ lưu trong trình duyệt của bạn.';
  const savedNote = store.get('note', null);
  el.note.value = typeof savedNote === 'string' ? savedNote : SAMPLE;

  const renderCount = () => { el.noteCount.textContent = el.note.value.length + ' ký tự'; };
  el.note.addEventListener('input', () => {
    store.set('note', el.note.value);
    renderCount();
  });

  /* =====================================================
     Hình mờ mã phiên + giờ
     ===================================================== */
  function makeSessionId() {
    const a = new Uint8Array(4);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(a);
    else for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
    const hex = Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
    return hex.slice(0, 4) + '-' + hex.slice(4);
  }
  const sessionId = makeSessionId();

  function renderWatermark() {
    el.wm.hidden = !settings.wm;
    if (!settings.wm) return;
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const label = sessionId + ' · ' + p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="260" height="140">' +
      '<text x="130" y="75" text-anchor="middle" transform="rotate(-24 130 70)" ' +
      'font-family="monospace" font-size="14" fill="white" fill-opacity="0.13">' + label + '</text></svg>';
    el.wm.style.backgroundImage = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
  }

  /* =====================================================
     Tùy chọn, thử nghiệm, nhật ký
     ===================================================== */
  $$('[data-opt]').forEach((input) => {
    const key = input.dataset.opt;
    input.checked = !!settings[key];
    input.addEventListener('change', () => {
      settings[key] = input.checked;
      save();
      if (key === 'wm') renderWatermark();
      if (key === 'blur' && !input.checked) { unlock('blur'); unlock('hidden'); }
      if (key === 'leave' && !input.checked) unlock('leave');
    });
  });

  el.timer.value = String(settings.timer);
  el.timer.addEventListener('change', () => {
    settings.timer = Number(el.timer.value);
    save();
    setReveal(false);
  });

  el.holdMs.value = String(settings.holdMs);
  el.holdMs.addEventListener('change', () => {
    settings.holdMs = Number(el.holdMs.value);
    save();
  });

  el.btnTest.addEventListener('click', () => trigger('test', 2200, { count: false }));
  el.btnLock.addEventListener('click', () => lock('manual', 0));

  el.btnClearLog.addEventListener('click', () => {
    log.length = 0;
    blocked = 0;
    store.set('log', []);
    store.set('blocked', 0);
    renderLog();
    renderStats();
  });

  /* =====================================================
     Khởi tạo
     ===================================================== */
  if (isTouch) el.touchNote.hidden = false;
  renderCount();
  renderLog();
  renderWatermark();
  setInterval(renderWatermark, 30000);
  setMode(settings.mode);
})();
