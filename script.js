(function () {
  'use strict';

  var ROUNDS = 5;
  var MIN_DELAY_MS = 1500;
  var MAX_DELAY_MS = 4000;
  var EARLY_PAUSE_MS = 1200;
  var NEXT_PAUSE_MS = 900;
  var FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

  function $(id) {
    return document.getElementById(id);
  }

  var el = {
    introPanel: $('introPanel'),
    startBtn: $('startBtn'),
    testPanel: $('testPanel'),
    stage: $('stage'),
    stageText: $('stageText'),
    roundInfo: $('roundInfo'),
    falseInfo: $('falseInfo'),
    resultPanel: $('resultPanel'),
    bestVal: $('bestVal'),
    avgVal: $('avgVal'),
    medVal: $('medVal'),
    worstVal: $('worstVal'),
    ratingText: $('ratingText'),
    roundList: $('roundList'),
    shotPreview: $('shotPreview'),
    downloadLink: $('downloadLink'),
    shareBtn: $('shareBtn'),
    retryBtn: $('retryBtn')
  };

  // States: idle, waiting, early, black, pause, done
  var state = 'idle';
  var timers = [];
  var results = [];
  var falseStarts = 0;
  var blackAt = 0;

  var shotUrl = null;
  var shareFile = null;

  /* ---------- helpers ---------- */

  function pad(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function formatDate(d) {
    return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear() +
      ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function fileStamp(d) {
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) +
      '-' + pad(d.getHours()) + pad(d.getMinutes());
  }

  function rate(avg) {
    if (avg < 200) return 'Rất nhanh';
    if (avg < 250) return 'Nhanh';
    if (avg < 350) return 'Trung bình';
    return 'Chậm';
  }

  function computeStats(arr) {
    var s = arr.slice().sort(function (a, b) { return a - b; });
    var sum = 0;
    for (var i = 0; i < s.length; i++) sum += s[i];
    var mid = Math.floor(s.length / 2);
    var median = s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
    return {
      best: s[0],
      worst: s[s.length - 1],
      avg: Math.round(sum / s.length),
      median: median
    };
  }

  function clearTimers() {
    for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
    timers = [];
  }

  function later(fn, ms) {
    timers.push(setTimeout(fn, ms));
  }

  function setStage(mode, text) {
    el.stage.className = 'stage ' + mode;
    el.stageText.textContent = text;
  }

  function updateInfo() {
    el.roundInfo.textContent = 'Đã đo ' + results.length + '/' + ROUNDS;
    el.falseInfo.textContent = 'Chạm sớm: ' + falseStarts;
  }

  /* ---------- test flow ---------- */

  function startTest() {
    clearTimers();
    results = [];
    falseStarts = 0;
    hideShot();
    el.introPanel.hidden = true;
    el.resultPanel.hidden = true;
    el.testPanel.hidden = false;
    updateInfo();
    nextRound();
  }

  function nextRound() {
    if (results.length >= ROUNDS) {
      finish();
      return;
    }
    state = 'waiting';
    updateInfo();
    setStage('waiting', 'Chờ màn hình đen...');
    var delay = MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS);
    later(showBlack, delay);
  }

  function showBlack() {
    if (state !== 'waiting') return;
    // The change is applied inside an animation frame, so the time taken
    // here is the start of the frame in which the black screen is painted.
    requestAnimationFrame(function () {
      if (state !== 'waiting') return;
      state = 'black';
      blackAt = performance.now();
      setStage('black', 'CHẠM NGAY!');
    });
  }

  function onTap(eventTime) {
    var t = typeof eventTime === 'number' ? eventTime : performance.now();

    if (state === 'waiting') {
      falseStarts++;
      clearTimers();
      state = 'early';
      setStage('early', 'Quá sớm! Lần này không được tính. Chờ màn hình đen rồi chạm lại.');
      updateInfo();
      later(nextRound, EARLY_PAUSE_MS);
      return;
    }

    if (state === 'black') {
      var ms = Math.max(0, Math.round(t - blackAt));
      results.push(ms);
      state = 'pause';
      setStage('done', ms + ' ms');
      updateInfo();
      later(nextRound, NEXT_PAUSE_MS);
    }
  }

  function finish() {
    state = 'done';
    clearTimers();
    setStage('done', 'Xong!');

    var st = computeStats(results);
    el.bestVal.textContent = st.best + ' ms';
    el.avgVal.textContent = st.avg + ' ms';
    el.medVal.textContent = st.median + ' ms';
    el.worstVal.textContent = st.worst + ' ms';
    el.ratingText.textContent = 'Đánh giá theo trung bình: ' + rate(st.avg) + '.';

    el.roundList.textContent = '';
    for (var i = 0; i < results.length; i++) {
      var li = document.createElement('li');
      li.textContent = 'Lần ' + (i + 1) + ': ' + results[i] + ' ms';
      el.roundList.appendChild(li);
    }

    el.testPanel.hidden = true;
    el.resultPanel.hidden = false;
    el.resultPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });

    buildShot(st);
  }

  /* ---------- result image ---------- */

  function drawText(g, x, y, str, font, color, align) {
    g.font = font;
    g.fillStyle = color;
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    g.fillText(str, x, y);
  }

  function drawRow(g, y, label, value) {
    drawText(g, 60, y, label, '400 40px ' + FONT, '#555555', 'left');
    drawText(g, 1080 - 60, y, value, '700 40px ' + FONT, '#111111', 'right');
  }

  function drawLine(g, y) {
    g.fillStyle = '#dddddd';
    g.fillRect(60, y, 1080 - 120, 2);
  }

  function buildShot(st) {
    var W = 1080;
    var H = 1420;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var g = canvas.getContext('2d');

    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, W, H);

    g.fillStyle = '#000000';
    g.fillRect(0, 0, W, 240);
    drawText(g, 60, 110, 'Kết quả test độ nhạy', '700 76px ' + FONT, '#ffffff', 'left');
    drawText(g, 60, 180, formatDate(new Date()), '400 36px ' + FONT, '#cccccc', 'left');

    drawText(g, 60, 330, 'Trung bình', '400 38px ' + FONT, '#555555', 'left');
    drawText(g, 60, 470, st.avg + ' ms', '700 160px ' + FONT, '#111111', 'left');
    drawText(g, 60, 540, 'Đánh giá: ' + rate(st.avg), '600 40px ' + FONT, '#111111', 'left');

    drawLine(g, 580);
    drawRow(g, 640, 'Nhanh nhất', st.best + ' ms');
    drawRow(g, 700, 'Chậm nhất', st.worst + ' ms');
    drawRow(g, 760, 'Trung vị', st.median + ' ms');
    drawRow(g, 820, 'Chạm sớm (không tính)', String(falseStarts));

    drawLine(g, 860);
    drawText(g, 60, 920, 'Chi tiết từng lần', '700 40px ' + FONT, '#111111', 'left');
    for (var i = 0; i < results.length; i++) {
      drawRow(g, 980 + i * 56, 'Lần ' + (i + 1), results[i] + ' ms');
    }

    drawLine(g, 1250);
    drawText(g, 60, 1310, 'Gồm cả phản xạ người đo và độ trễ thiết bị.', '400 30px ' + FONT, '#555555', 'left');
    drawText(g, 60, 1355, 'Sai số tối đa khoảng 1 khung hình.', '400 30px ' + FONT, '#555555', 'left');

    canvas.toBlob(function (blob) {
      if (!blob) {
        el.ratingText.textContent += ' (Không tạo được ảnh trên trình duyệt này.)';
        return;
      }

      if (shotUrl) URL.revokeObjectURL(shotUrl);
      shotUrl = URL.createObjectURL(blob);
      var fileName = 'ket-qua-do-do-nhay-' + fileStamp(new Date()) + '.png';

      el.shotPreview.src = shotUrl;
      el.shotPreview.hidden = false;
      el.downloadLink.href = shotUrl;
      el.downloadLink.download = fileName;
      el.downloadLink.hidden = false;

      shareFile = null;
      try {
        if (typeof File === 'function' && navigator.canShare) {
          var f = new File([blob], fileName, { type: 'image/png' });
          if (navigator.canShare({ files: [f] })) shareFile = f;
        }
      } catch (err) {
        shareFile = null;
      }
      el.shareBtn.hidden = !shareFile;
    }, 'image/png');
  }

  function hideShot() {
    el.shotPreview.hidden = true;
    el.shotPreview.removeAttribute('src');
    el.downloadLink.hidden = true;
    el.shareBtn.hidden = true;
    shareFile = null;
  }

  /* ---------- events ---------- */

  el.startBtn.addEventListener('click', startTest);
  el.retryBtn.addEventListener('click', startTest);

  el.stage.addEventListener('pointerdown', function (e) {
    onTap(e.timeStamp);
  });

  el.stage.addEventListener('keydown', function (e) {
    if (e.repeat) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      onTap();
    }
  });

  el.shareBtn.addEventListener('click', function () {
    if (!shareFile || !navigator.share) return;
    navigator.share({ files: [shareFile], title: 'Kết quả test độ nhạy' }).catch(function () {});
  });
})();
