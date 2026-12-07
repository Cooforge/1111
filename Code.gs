/**
 * ============================================================================
 *  🍔 Ăn Uống Thỏa Thích | Dopamine Sites
 *  GOOGLE APPS SCRIPT — Đếm LƯỢT TRUY CẬP (mỗi trình duyệt chỉ được tính 1 lần)
 * ============================================================================
 *
 *  ĐỊNH DẠNG GOOGLE SHEETS (giống hình bạn gửi):
 *      • Tên trang tính : Counter
 *      • Ô A1           : tổng số lượt truy cập, bắt đầu từ 0
 *    Mỗi trình duyệt mới vào web → ô A1 tự động tăng thêm 1.
 *    (Nếu A1 đang là 85 thì lượt tiếp theo là 86 — đếm tiếp, không đếm lại từ đầu.)
 *
 *  CÁCH DÙNG (chỉ 3 bước, làm 1 lần duy nhất):
 *
 *  1) Mở file Google Sheets của bạn (hoặc tạo mới) → menu
 *     "Tiện ích mở rộng" → "Apps Script" → xóa hết code cũ → dán TOÀN BỘ file
 *     này vào → bấm 💾 Lưu.
 *     (Dùng cách này thì số đếm ghi thẳng vào file Sheets đó. Nếu tạo dự án ở
 *      script.google.com thì script sẽ tự tạo 1 file Google Sheets mới.)
 *
 *  2) Chọn hàm  setup  ở thanh trên → bấm ▶ Chạy → cấp quyền cho Google.
 *     Script tự tạo trang tính "Counter" với A1 = 0 (nếu chưa có).
 *     Sau đó bấm "Triển khai" → "Tùy chọn triển khai mới" → bánh răng ⚙ chọn
 *     "Ứng dụng web":
 *        • Thực thi với tư cách  : Tôi
 *        • Người có quyền truy cập: Bất kỳ ai   (Anyone)
 *     → "Triển khai" → copy "URL ứng dụng web" (kết thúc bằng /exec).
 *
 *     ĐƯỜNG LINK SCRIPT TỰ ĐỘNG XUẤT HIỆN ở:
 *        – Nhật ký thực thi (Execution log) khi chạy hàm setup
 *        – Ghi chú (note) của ô A1 trong trang tính Counter (rê chuột / chạm vào ô)
 *        – Trang trạng thái khi bạn mở thẳng URL /exec trên trình duyệt
 *
 *  3) Mở file  script.js  trên GitHub, dán đường link vào dòng đầu tiên:
 *        const APPS_SCRIPT_URL = 'https://script.google.com/macros/s/.../exec';
 *     Xong! Từ giờ số lượt truy cập TỰ ĐỘNG cập nhật, không cần tải lại hay
 *     sửa gì thêm.
 *
 *  LƯU Ý
 *   • Mỗi trình duyệt có 1 mã ngẫu nhiên lưu trong trình duyệt → chỉ được tính
 *     1 lượt duy nhất, mở lại bao nhiêu lần cũng không tăng thêm.
 *   • Nếu bạn sửa code này sau khi đã triển khai: Triển khai → Quản lý triển
 *     khai → ✏ Chỉnh sửa → Phiên bản: "Phiên bản mới" → Triển khai.
 *     (URL /exec giữ nguyên, không phải dán lại.)
 *   • Bạn có thể tự sửa số ở ô A1 bất cứ lúc nào (ví dụ đặt lại về 0).
 * ============================================================================
 */

const CFG = {
  FILE_NAME: 'Ăn Uống Thỏa Thích - Lượt truy cập',
  SHEET: 'Counter',        // tên trang tính
  CELL: 'A1',              // ô chứa số lượt truy cập
  DEDUPE_SECONDS: 21600    // chống tính trùng khi trình duyệt gửi lại (tối đa 6 giờ)
};

/* ------------------------------------------------------------------ */
/*  ĐIỂM VÀO (web app)                                                  */
/* ------------------------------------------------------------------ */

function doGet(e) {
  const p = (e && e.parameter) || {};
  const action = String(p.action || '');

  // Mở thẳng đường link trên trình duyệt → hiện trang trạng thái + đường link Script.
  if (!action) return statusPage_();

  const lock = LockService.getScriptLock();
  let locked = false;
  let out;
  try {
    if (action === 'visit') {
      lock.waitLock(20000);          // tránh 2 người vào cùng lúc làm sai số
      locked = true;
      out = handleVisit_(p);
    } else {
      out = { ok: true, total: readTotal_(getCounterSheet_()) };
    }
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  } finally {
    if (locked) {
      try { lock.releaseLock(); } catch (e2) { /* bỏ qua */ }
    }
  }
  return reply_(out, p.callback);
}

function doPost(e) {
  return doGet(e);
}

/* ------------------------------------------------------------------ */
/*  CHẠY THỦ CÔNG 1 LẦN: tạo trang tính Counter + hiện đường link Script  */
/* ------------------------------------------------------------------ */

function setup() {
  const sheet = getCounterSheet_();
  writeLinkNote_(sheet);
  const url = getScriptUrl_();
  Logger.log('📄 Google Sheets : ' + sheet.getParent().getUrl());
  Logger.log('📊 Trang tính "' + CFG.SHEET + '", ô ' + CFG.CELL + ' = ' + readTotal_(sheet));
  Logger.log('🔗 Đường link Script (dán vào script.js): ' +
    (url || '(chưa có — hãy bấm Triển khai → Ứng dụng web rồi chạy lại hàm setup)'));
}

/* ------------------------------------------------------------------ */
/*  XỬ LÝ                                                               */
/* ------------------------------------------------------------------ */

function handleVisit_(p) {
  const id = cleanId_(p.id);
  if (!id) return { ok: false, error: 'Thiếu mã trình duyệt' };

  const sheet = getCounterSheet_();
  const cache = CacheService.getScriptCache();
  const key = 'seen_' + id;

  let total = readTotal_(sheet);
  let isNew = false;
  if (!cache.get(key)) {
    isNew = true;
    total += 1;
    sheet.getRange(CFG.CELL).setValue(total);
    cache.put(key, '1', CFG.DEDUPE_SECONDS);
    SpreadsheetApp.flush();
  }
  writeLinkNote_(sheet);
  return { ok: true, total: total, isNew: isNew };
}

/* ------------------------------------------------------------------ */
/*  GOOGLE SHEETS                                                       */
/* ------------------------------------------------------------------ */

function getSpreadsheet_() {
  let ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; }
  if (ss) return ss;

  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty('SHEET_ID');
  if (savedId) {
    try { return SpreadsheetApp.openById(savedId); } catch (e) { /* đã bị xóa → tạo lại */ }
  }
  ss = SpreadsheetApp.create(CFG.FILE_NAME);
  props.setProperty('SHEET_ID', ss.getId());
  return ss;
}

function getCounterSheet_() {
  const ss = getSpreadsheet_();
  let sh = ss.getSheetByName(CFG.SHEET);
  if (!sh) {
    sh = ss.insertSheet(CFG.SHEET);
    removeDefaultEmptySheets_(ss, sh);
  }
  const cell = sh.getRange(CFG.CELL);
  if (cell.getValue() === '' || cell.getValue() === null) {
    cell.setNumberFormat('0');
    cell.setValue(0);                 // bắt đầu từ 0
  }
  return sh;
}

function removeDefaultEmptySheets_(ss, keep) {
  const defaults = /^(Sheet|Trang tính|Bảng tính)\s?\d+$/i;
  ss.getSheets().forEach(function (s) {
    if (s.getSheetId() === keep.getSheetId()) return;
    if (ss.getSheets().length <= 1) return;
    if (defaults.test(s.getName()) && s.getLastRow() === 0 && s.getLastColumn() === 0) {
      try { ss.deleteSheet(s); } catch (e) { /* bỏ qua */ }
    }
  });
}

function readTotal_(sheet) {
  const n = Number(sheet.getRange(CFG.CELL).getValue());
  return (isFinite(n) && n >= 0) ? Math.floor(n) : 0;
}

/* ------------------------------------------------------------------ */
/*  ĐƯỜNG LINK SCRIPT TỰ ĐỘNG XUẤT HIỆN                                  */
/* ------------------------------------------------------------------ */

function getScriptUrl_() {
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

// Ghi đường link vào ghi chú của ô A1 (không làm đổi nội dung ô, chỉ ghi khi link thay đổi).
function writeLinkNote_(sheet) {
  const url = getScriptUrl_();
  const props = PropertiesService.getScriptProperties();
  if (!url || props.getProperty('LINK_WRITTEN') === url) return;
  try {
    sheet.getRange(CFG.CELL).setNote(
      '🔗 Đường link Script (dán vào script.js, dòng APPS_SCRIPT_URL):\n' + url +
      '\n\n👀 Ô này là tổng lượt truy cập — mỗi trình duyệt tính 1 lần.');
    props.setProperty('LINK_WRITTEN', url);
  } catch (e) { /* bỏ qua */ }
}

/* ------------------------------------------------------------------ */
/*  TIỆN ÍCH                                                            */
/* ------------------------------------------------------------------ */

function reply_(obj, callback) {
  const json = JSON.stringify(obj);
  if (callback && /^[A-Za-z_$][A-Za-z0-9_$.]{0,63}$/.test(String(callback))) {
    return ContentService
      .createTextOutput(callback + '(' + json + ');')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function cleanId_(v) {
  const s = String(v || '');
  return /^[A-Za-z0-9_-]{8,64}$/.test(s) ? s : '';
}

function esc_(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function statusPage_() {
  let total = 0;
  let sheetUrl = '';
  try {
    const sh = getCounterSheet_();
    total = readTotal_(sh);
    sheetUrl = sh.getParent().getUrl();
    writeLinkNote_(sh);
  } catch (err) {
    return HtmlService.createHtmlOutput(
      '<body style="font-family:system-ui;padding:24px"><h2>⚠️ Chưa cấp quyền hoặc có lỗi</h2><pre>' +
      esc_(String((err && err.message) || err)) + '</pre></body>'
    ).setTitle('Ăn Uống Thỏa Thích — Apps Script');
  }
  const url = getScriptUrl_();
  const html =
    '<!doctype html><html lang="vi"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>' +
    'body{font-family:system-ui,Segoe UI,Arial,sans-serif;margin:0;padding:24px;background:#fff;color:#111}' +
    '.c{max-width:680px;margin:auto;border:3px solid #111;border-radius:18px;padding:22px;box-shadow:6px 6px 0 #ff3d8b}' +
    'h1{margin:0 0 6px;font-size:22px}.n{font-size:44px;font-weight:800;margin:8px 0}' +
    'input{width:100%;box-sizing:border-box;padding:10px;font-size:14px;border:2px solid #111;border-radius:10px}' +
    'a{color:#7c4dff;font-weight:700}p{line-height:1.5}' +
    '</style></head><body><div class="c">' +
    '<h1>🍔 Ăn Uống Thỏa Thích | Dopamine Sites</h1>' +
    '<p>✅ Script đang hoạt động.</p>' +
    '<div>👀 Tổng lượt truy cập (trang tính “' + esc_(CFG.SHEET) + '”, ô ' + CFG.CELL + ')</div><div class="n">' + total + '</div>' +
    '<p><b>🔗 Đường link Script</b> (copy rồi dán vào <code>script.js</code>):</p>' +
    '<input readonly value="' + esc_(url || 'Chưa triển khai Ứng dụng web') + '" onclick="this.select()">' +
    (sheetUrl ? '<p>📄 <a href="' + esc_(sheetUrl) + '" target="_blank" rel="noopener">Mở Google Sheets lưu dữ liệu</a></p>' : '') +
    '</div></body></html>';
  return HtmlService.createHtmlOutput(html)
    .setTitle('Ăn Uống Thỏa Thích — Apps Script')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}
