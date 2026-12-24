// highlight.js — kiểu chữ nào hợp chế độ Highlight nào (Không / Từ khoá / Karaoke). Dùng chung cho panel và test.
(function (root) {
  'use strict';
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  // word: từ được nhấn trông khác chữ thường. read: từ chưa đọc mờ / ẩn đi, chỉ có tác dụng khi Karaoke.
  function look(values) {
    var v = values || {}, diff = function (k) { return v['Base ' + k] !== undefined && v['Highlight ' + k] !== undefined && !same(v['Base ' + k], v['Highlight ' + k]); };
    var own = v['Highlight Color'] === undefined || v['Base Color'] === undefined;   // không ghi màu: theo màu nhấn sẵn của MOGRT gốc
    var word = !v['Highlight All'] && (own || diff('Color') || diff('Font Size') || diff('Stroke Width') || diff('All Caps') ||
      (v['Highlight Stroke Width'] > 0 && diff('Stroke Color')) || v['Enable Gradient'] === true);
    return { word: !!(word || v['Word Box Opacity'] > 0), read: typeof v['Upcoming Opacity'] === 'number' && v['Upcoming Opacity'] < 100 };
  }
  // Style ghi highlight.mode = "none": chữ nào to, chữ nào nhỏ đã cố định trong file (từ đầu tiên), Keyword và Karaoke không có tác dụng.
  function fixed(preset) { return ((preset || {}).highlight || {}).mode === 'none'; }
  // pop: hiệu ứng đang chọn làm từ bật lên khi được đọc (Word Pop).
  function modes(values, pop, off) {
    if (off) return { none: true, keyword: false, karaoke: false };
    var l = look(values);
    return { none: true, keyword: l.word, karaoke: l.word || l.read || !!pop };
  }
  // Chế độ nên dùng khi đổi kiểu: kiểu sinh ra cho Karaoke → Karaoke; còn lại giữ lựa chọn của người dùng nếu có tác dụng.
  function choose(preset, pop, want) {
    var m = modes((preset || {}).values, pop, fixed(preset));
    if (((preset || {}).suggest || {}).highlight === 'karaoke' && m.karaoke) return 'karaoke';
    return m[want] ? want : 'none';
  }
  var api = { fixed: fixed, look: look, modes: modes, choose: choose };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.HL = api;
}(typeof window !== 'undefined' ? window : this));
