/*
 * cep-helper/jsx/cx-core.js — phần thuần của việc ghi MOGRT. Chạy được trong ExtendScript (#include) và Node (test).
 * Chữ MOGRT làm từ After Effects: ô chữ getValue() trả chuỗi JSON, chữ hiển thị ở "textEditValue".
 * Chỉ thay đúng trường đó để font / cỡ / style của mẫu giữ nguyên.
 * ES3: không let/const, arrow, forEach. Tên toàn cục tiền tố cx / CX_ (engine ExtendScript dùng chung giữa các extension).
 */
var CX_TICKS = 254016000000;
var CX_TEXT_RE = /"textEditValue"\s*:\s*"((?:[^"\\]|\\.)*)"/;

function cxTicks(sec) { return String(Math.round(Number(sec) * CX_TICKS)); }
// Giây → ticks đúng mép khung hình của sequence (timebase = ticks một khung). Mép cuối clip này và mép đầu clip sau
// cùng qua đây thì trùng nhau; để lệch khung thì karaoke hở 1 khung, chữ chớp.
function cxFrameTicks(sec, timebase) {
  var tb = Number(timebase);
  if (!(tb > 0)) { return cxTicks(sec); }
  return String(Math.round(Number(sec) * CX_TICKS / tb) * tb);
}

function cxIsText(raw) { return typeof raw === 'string' && CX_TEXT_RE.test(raw); }

// Chuỗi → nội dung chuỗi JSON; ký tự ngoài ASCII → \uXXXX (tiếng Việt đi qua evalScript và JSON của Premiere an toàn).
function cxEscape(s) {
  s = String(s);
  var out = '', i, c, h;
  for (i = 0; i < s.length; i++) {
    c = s.charCodeAt(i);
    if (c === 34) { out += '\\"'; }
    else if (c === 92) { out += '\\\\'; }
    else if (c === 10) { out += '\\n'; }
    else if (c === 13) { out += '\\r'; }
    else if (c === 9) { out += '\\t'; }
    else if (c < 32 || c > 126) { h = c.toString(16); while (h.length < 4) { h = '0' + h; } out += '\\u' + h; }
    else { out += s.charAt(i); }
  }
  return out;
}

function cxUnescape(s) {
  var out = '', i, ch, nx;
  for (i = 0; i < s.length; i++) {
    ch = s.charAt(i);
    if (ch !== '\\') { out += ch; continue; }
    nx = s.charAt(++i);
    if (nx === 'n') { out += '\n'; }
    else if (nx === 'r') { out += '\r'; }
    else if (nx === 't') { out += '\t'; }
    else if (nx === 'u') { out += String.fromCharCode(parseInt(s.substr(i + 1, 4), 16)); i += 4; }
    else { out += nx; }
  }
  return out;
}

function cxReadText(raw) {
  if (typeof raw !== 'string') { return null; }
  var m = CX_TEXT_RE.exec(raw);
  return m ? cxUnescape(m[1]) : null;
}

function cxWriteText(raw, text) {
  if (!cxIsText(raw)) { return null; }
  var enc = '"textEditValue":"' + cxEscape(text) + '"';
  return raw.replace(CX_TEXT_RE, function () { return enc; });
}

// Đổi font của ô chữ (tên PostScript), giữ chữ và mọi thứ khác. MOGRT không cho đổi font → null.
// Premiere lưu font theo từng đoạn chữ: "fontEditValue":["Montserrat-Black"]; definition.json thì là chuỗi đơn.
var CX_FONT_RE = /"fontEditValue"\s*:\s*(\[[^\]]*\]|"(?:[^"\\]|\\.)*")/;
function cxWriteFont(raw, font) {
  if (!cxIsText(raw) || /"capPropFontEdit"\s*:\s*false/.test(raw)) { return null; }
  var m = CX_FONT_RE.exec(raw), one = '"' + cxEscape(font) + '"', n, i, out;
  if (!m) { return null; }
  if (m[1].charAt(0) !== '[') { out = one; }
  else {
    n = (m[1].match(/"(?:[^"\\]|\\.)*"/g) || [1]).length; out = one;
    for (i = 1; i < n; i++) { out += ',' + one; }
    out = '[' + out + ']';
  }
  return raw.replace(CX_FONT_RE, function () { return '"fontEditValue":' + out; });
}

// Tên ô (không phân biệt hoa thường, bỏ khoảng trắng hai đầu) → vị trí; không có → -1.
function cxFindParam(names, want) {
  var w = String(want).replace(/^\s+|\s+$/g, '').toLowerCase(), i;
  for (i = 0; i < names.length; i++) {
    if (String(names[i]).replace(/^\s+|\s+$/g, '').toLowerCase() === w) { return i; }
  }
  return -1;
}

// Tên clip Crossianeer đặt lên timeline: "CX · <chữ>" (để tìm lại khi cập nhật / xoá).
var CX_PREFIX = 'CX \u00b7 ';
function cxClipName(text) {
  var t = String(text).replace(/\s+/g, ' ');
  return CX_PREFIX + (t.length > 40 ? t.substr(0, 40) + '\u2026' : t);
}
function cxIsOurs(name) { return String(name).indexOf(CX_PREFIX) === 0; }

// JSON.stringify tối giản cho ExtendScript (không có JSON sẵn).
function cxStringify(v) {
  var t = typeof v, i, out, k;
  if (v === null || v === undefined || (t === 'number' && !isFinite(v))) { return 'null'; }
  if (t === 'number' || t === 'boolean') { return String(v); }
  if (t === 'string') { return '"' + cxEscape(v) + '"'; }
  if (v instanceof Array) {
    out = [];
    for (i = 0; i < v.length; i++) { out.push(cxStringify(v[i])); }
    return '[' + out.join(',') + ']';
  }
  out = [];
  for (k in v) { if (v.hasOwnProperty(k) && typeof v[k] !== 'function') { out.push('"' + cxEscape(k) + '":' + cxStringify(v[k])); } }
  return '{' + out.join(',') + '}';
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { cxTicks: cxTicks, cxFrameTicks: cxFrameTicks, cxIsText: cxIsText, cxEscape: cxEscape, cxUnescape: cxUnescape, cxReadText: cxReadText,
    cxWriteText: cxWriteText, cxWriteFont: cxWriteFont, cxFindParam: cxFindParam, cxClipName: cxClipName, cxIsOurs: cxIsOurs, cxStringify: cxStringify, CX_TICKS: CX_TICKS };
}
