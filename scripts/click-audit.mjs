// scripts/click-audit.mjs — test BẤM CHUỘT THẬT trên panel Crossianeer trong Premiere.
// ui-audit.mjs chỉ đo hình học và gọi el.click() trong JS — không bắt được nút "bấm không ăn" khi người dùng bấm thật
// (cửa sổ nổi nuốt cú bấm, ô nhập native đè lên nút, nút bị cắt trong khung cuộn…). Script này:
//   1. Bấm khô: chặn mọi xử lý click trong panel, bấm chuột thật vào giữa TỪNG nút đang hiện ở nhiều trạng thái,
//      kiểm tra cú bấm có tới đúng nút đó không. Không nút nào chạy thật (không chạm timeline, không gọi AI).
//   2. Bấm thật: các nút chỉ đổi giao diện (chọn nguồn lời, highlight, ngắt dòng, tab, checkbox…) — kiểm tra trạng thái đổi đúng.
//   3. Cú bấm đầu tiên sau khi bấm ra ngoài panel nổi.
//   node scripts/click-audit.mjs [regex tên phần]   (cả bộ mất khoảng 15 phút)
// Cần: Premiere mở project nháp, panel Crossianeer đang NỔI (floating) và không bị che, UXP Developer Tools mở,
// quyền Accessibility cho app chạy lệnh. Chuột sẽ tự di chuyển trong lúc chạy — đừng đụng chuột.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENES, reset, evalPanel, restore } from './ui-audit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(os.homedir(), 'Library', 'Caches', 'Crossianeer', 'click');
const SRC = path.join(ROOT, 'scripts', 'click.swift');
if (!fs.existsSync(BIN) || fs.statSync(BIN).mtimeMs < fs.statSync(SRC).mtimeMs) {
  fs.mkdirSync(path.dirname(BIN), { recursive: true });
  execFileSync('swiftc', ['-O', SRC, '-o', BIN], { stdio: 'inherit' });
}
const tool = (...a) => execFileSync(BIN, a.map(String), { encoding: 'utf8', timeout: 120000 });
const sleep = ms => execFileSync('sleep', [String(ms / 1000)]);
const issues = [];
const bad = (...x) => { issues.push(x); console.log('   ✗ ' + x.join(' | ')); };

// ---------- cửa sổ + đưa Premiere lên trước ----------
function windows() {
  return tool('win').trim().split('\n').filter(Boolean).map(l => { const [pid, id, x, y, w, h, ...n] = l.split(' '); return { pid, id, x: +x, y: +y, w: +w, h: +h, name: n.join(' ') }; });
}
function front(pid) {
  const exe = execFileSync('ps', ['-p', pid, '-o', 'comm='], { encoding: 'utf8' }).trim();
  const app = exe.replace(/\/Contents\/MacOS\/.*$/, '');
  execFileSync('open', ['-a', app]);
  sleep(800);
}

// ---------- trong panel ----------
// Ghi mọi cú bấm (toạ độ + phần tử trúng). Ở chế độ khô thì chặn luôn, không xử lý nào chạy.
const HOOK = `(()=>{
  if (!window.__ca) {
    window.__ca = { dry: false, log: [] };
    const nm = e => !e || !e.tagName ? String(e) : e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\\s+/).join('.') : '') + ((e.textContent || '').trim() ? ' "' + e.textContent.trim().replace(/\\s+/g, ' ').slice(0, 24) + '"' : '');
    const rec = ev => {
      const t = ev.target, own = t && t.closest ? t.closest('[data-ca]') : null;
      if (ev.type === 'mousedown' || ev.type === 'click') __ca.log.push({ t: ev.type, x: Math.round(ev.clientX), y: Math.round(ev.clientY), ca: own ? +own.getAttribute('data-ca') : -1, hit: nm(t) });
      if (__ca.dry) { ev.stopImmediatePropagation(); ev.preventDefault(); }
    };
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach(t => document.addEventListener(t, rec, true));
    // Cuộn mọi khung cha để phần tử ra giữa. UXP KHÔNG chặn scrollTop vượt cuối (gán 9999 là cuộn ra vùng trống) → tự kẹp.
    window.__caShow = e => {
      for (let sc = e.parentElement; sc && sc !== document.body; sc = sc.parentElement) {
        const s = getComputedStyle(sc);
        if (!/auto|scroll/.test((s.overflowY || '') + (s.overflow || '')) || sc.scrollHeight <= sc.clientHeight + 1) continue;
        const q = sc.getBoundingClientRect(), r = e.getBoundingClientRect();
        sc.scrollTop = Math.max(0, Math.min(sc.scrollHeight - sc.clientHeight, sc.scrollTop + (r.top + r.height / 2) - (q.top + q.height / 2)));
      }
    };
  }
  return 1;
})()`;
const SET = (k, v) => `(()=>{window.__ca.${k}=${JSON.stringify(v)};return 1})()`;
const TAKE = `(()=>{const l=window.__ca.log.splice(0);return l})()`;

// Đánh số các nút đang hiện (chưa bấm), cuộn tới nhóm kế tiếp nếu cần; trả toạ độ tâm những nút bấm được NGAY.
const ROUND = `(()=>{
  const R = e => e.getBoundingClientRect();
  const cs = e => { try { return getComputedStyle(e); } catch (x) { return {}; } };
  const hiddenUp = e => { for (let x = e; x && x !== document.body; x = x.parentElement) { if ((cs(x).display || '') === 'none' || (x.classList && x.classList.contains('hidden'))) return true; } return false; };
  const dlg = document.getElementById('dlg'), modal = dlg && !dlg.classList.contains('hidden');
  document.getElementById('tip').className = 'tip hidden';
  document.getElementById('toast').className = 'toast hidden';
  const all = Array.from(document.querySelectorAll('[role=button],[role=checkbox],.card,.chip')).filter(e => !hiddenUp(e) && e.getAttribute('aria-disabled') !== 'true' && (!modal || dlg.contains(e)) && !e.closest('#tip'));
  all.forEach(e => { if (!e.hasAttribute('data-ca')) e.setAttribute('data-ca', String(window.__caN = (window.__caN || 0) + 1)); });
  const done = window.__caDone || (window.__caDone = {});
  // Vùng nhìn thấy = giao của khung phần tử với mọi khung cha cắt nội dung (cuộn / overflow hidden) và #app.
  const box = e => { let r = R(e), L = r.left, T = r.top, Rr = r.right, B = r.bottom;
    for (let x = e.parentElement; x && x !== document.body; x = x.parentElement) { const s = cs(x); if (/auto|scroll|hidden/.test((s.overflow || '') + (s.overflowY || '') + (s.overflowX || ''))) { const q = R(x); L = Math.max(L, q.left); T = Math.max(T, q.top); Rr = Math.min(Rr, q.right); B = Math.min(B, q.bottom); } }
    const a = R(document.getElementById('app')); L = Math.max(L, a.left); T = Math.max(T, a.top); Rr = Math.min(Rr, a.right); B = Math.min(B, a.bottom);
    return { L, T, R: Rr, B, w: r.width, h: r.height }; };
  const fully = e => { const b = box(e); return b.R - b.L >= b.w - 1 && b.B - b.T >= b.h - 1 && b.w > 0 && b.h > 0; };
  let todo = all.filter(e => !done[e.getAttribute('data-ca')]);
  if (!todo.length) return { left: 0, now: [] };
  let now = todo.filter(fully);
  if (!now.length) {
    // Cuộn khung chứa nút chưa bấm đầu tiên cho nút đó ra giữa.
    window.__caShow(todo[0]);
    now = todo.filter(fully);
    if (!now.length) { todo.forEach(x => done[x.getAttribute('data-ca')] = 1); return { left: 0, now: [], unreachable: todo.map(x => (x.id || x.className) + ' "' + (x.textContent || '').trim().slice(0, 20) + '"') }; }
  }
  now.forEach(x => done[x.getAttribute('data-ca')] = 1);
  return { left: todo.length - now.length, now: now.map(e => { const r = R(e); return { ca: +e.getAttribute('data-ca'), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), name: (e.id ? '#' + e.id : e.className.split(' ')[0]) + ' "' + (e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 22) + '"' }; }) };
})()`;
const CLEAR = `(()=>{document.querySelectorAll('[data-ca]').forEach(e=>e.removeAttribute('data-ca'));window.__caDone={};window.__caN=0;return 1})()`;

let OFF = null;   // client (panel) → màn hình
function calibrate(win) {
  const ref = evalPanel(`(()=>{const r=document.querySelector('footer').getBoundingClientRect();return [Math.round(r.left+40),Math.round(r.top+r.height/2)]})()`);
  for (let k = 0; k < 3; k++) {
    evalPanel(TAKE);
    tool('click', win.x + 2 + ref[0], win.y + 44 + ref[1]);
    const raw = evalPanel(TAKE);
    if (process.env.CA_DEBUG) console.log('calib', ref, raw);
    const l = Array.isArray(raw) ? raw : [];   // chế độ khô chặn pointerdown → UXP không phát mousedown, chỉ còn click
    if (l.length) { OFF = [win.x + 2 + ref[0] - l[0].x, win.y + 44 + ref[1] - l[0].y]; return true; }
  }
  return false;
}

function dryScene(label) {
  evalPanel(CLEAR);
  let n = 0;
  for (let round = 0; round < 40; round++) {
    const r = evalPanel(ROUND);
    if (!r || typeof r !== 'object') { bad(label, 'không quét được nút', String(r)); return; }
    (r.unreachable || []).forEach(u => bad(label, 'nút không cuộn tới được để bấm', u));
    if (!r.now.length) break;
    evalPanel(TAKE);
    tool('click', ...r.now.flatMap(e => [e.x + OFF[0], e.y + OFF[1]]));
    sleep(200);
    const log = evalPanel(TAKE).filter(e => e.t === 'click' || e.t === 'mousedown');
    for (const e of r.now) {
      n++;
      const at = log.filter(l => Math.abs(l.x - e.x) <= 3 && Math.abs(l.y - e.y) <= 3);
      const c = at.find(l => l.t === 'click') || at[0];
      if (!c) bad(label, e.name, 'bấm không tới panel (không có sự kiện nào) — có thể bị ô native / cửa sổ khác che');
      else if (c.ca !== e.ca) bad(label, e.name, 'bấm lại trúng: ' + c.hit);
    }
  }
  console.log(`   ${label}: đã bấm khô ${n} nút`);
}

// Bấm thật vào nút có selector, rồi kiểm tra biểu thức trạng thái.
function wet(label, sel, check) {
  const c = evalPanel(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;window.__caShow(e);const r=e.getBoundingClientRect();return [Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]})()`);
  if (!Array.isArray(c)) return bad(label, sel, 'không thấy nút');
  tool('click', c[0] + OFF[0], c[1] + OFF[1]);
  sleep(250);
  const ok = evalPanel(check);
  if (ok !== true) bad(label, sel, 'bấm xong trạng thái chưa đổi: ' + JSON.stringify(ok));
  else console.log('   ✓ ' + label);
}

const run = () => {
  // Máy khoá màn hình thì cú bấm giả không tới đâu cả → giữ màn hình sáng trong lúc chạy, và dừng nếu đang khoá.
  spawn('caffeinate', ['-d', '-u', '-w', String(process.pid)], { stdio: 'ignore', detached: true }).unref();
  if (/locked: 1/.test(tool('locked'))) { console.log('⚠⚠ Màn hình đang khoá — mở khoá máy rồi chạy lại (cú bấm thật không tới được panel).'); process.exit(1); }
  if (evalPanel('typeof CXUI') !== 'object') { console.log('⚠⚠ JS của panel không chạy (window.CXUI không có) — panel đang hỏng, xem console trong UXP Developer Tools.'); process.exit(1); }
  // Panel nổi bị Premiere ẩn khi app khác ở trước → đưa Premiere lên trước rồi mới tìm cửa sổ.
  const pm = windows().find(w => w.name) || null;
  if (pm) front(pm.pid);
  const ws = windows();
  const app = evalPanel(`(()=>{const b=document.getElementById('app').getBoundingClientRect();return [Math.round(b.width),Math.round(b.height)]})()`);
  const win = ws.filter(w => !w.name && w.w >= 200).sort((a, b) => Math.abs(a.w - app[0]) - Math.abs(b.w - app[0]))[0];
  const main = ws.find(w => w.name);
  if (!win) { console.log('⚠ Panel không ở dạng NỔI — kéo panel ra thành cửa sổ nổi rồi chạy lại.'); process.exit(1); }
  console.log('Cửa sổ panel:', win);
  const saved = evalPanel(`JSON.stringify({script:document.getElementById('script').value,ls:Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)]))})`);
  try {
    front(win.pid);
    evalPanel(reset); evalPanel(HOOK); evalPanel(SET('dry', true));
    if (!calibrate(win)) { console.log('⚠ Không bấm được vào panel (thiếu quyền Accessibility, hoặc panel bị cửa sổ khác che).'); return; }
    console.log('Lệch toạ độ panel → màn hình:', OFF);

    console.log('\n1. Bấm khô từng nút (chặn xử lý — không gì chạy thật)');
    const MODE = v => `(()=>{CXUI.showTab('create');document.querySelector('main').scrollTop=0;window.__ca.dry=false;document.querySelector('#mode [data-v=${v}]').click();window.__ca.dry=true;return CXUI.S.mode})()`;
    const pick = Object.fromEntries(SCENES.map(s => [s[0], s[1]]));
    const plan = [
      ['tạo caption · dán script', MODE('script')],
      ['tạo caption · tự nghe', MODE('auto')],
      ['tạo caption · file SRT', MODE('srt')],
      ['tạo caption · có kết quả', `(()=>{window.__ca.dry=false;document.querySelector('#mode [data-v=script]').click();window.__ca.dry=true;return 1})()`, '04-ket-qua-dai'],
      ['hướng dẫn', null, '06-huong-dan'],
      ['từ điển', null, '07-tu-dien'],
      ['kiểu chữ · danh sách', null, '08-kieu-chu'],
      ['tạo caption · bảng gradient', null, '08g-gradient'],
      ['banner · thư viện', null, '13-banner'],
      ['button · mở thiết lập', null, '13e-button-mo-thiet-lap'],
      ['button · bảng gradient', null, '13g-button-bang-gradient'],
      ['button · bảng màu đơn', null, '13h-button-mau-don'],
      ['kiểu chữ · hiệu ứng', null, '08b-hieu-ung'],
      ['kiểu chữ · thư viện thật', null, '08d-kieu-that'],
      ['cập nhật', null, '09-cap-nhat'],
    ];
    const only = process.argv[2] ? new RegExp(process.argv[2]) : null;   // vd 'button|banner' để bấm khô lại vài phần; '^$' = bỏ qua phần 1
    for (const [label, pre, scene] of plan.filter(x => !only || only.test(x[0]))) {
      if (pre) evalPanel(pre);
      if (scene) { evalPanel(SET('dry', false)); evalPanel(pick[scene]); evalPanel(SET('dry', true)); }
      sleep(500);
      dryScene(label);
      if (scene && /huong-dan|tu-dien/.test(scene)) evalPanel(`(()=>{CXUI.closeDialog();return 1})()`);
    }
    evalPanel(`(()=>{CXUI.stopPlay&&CXUI.stopPlay();return 1})()`);

    console.log('\n2. Bấm thật các nút chỉ đổi giao diện');
    evalPanel(reset); evalPanel(SET('dry', false)); evalPanel(CLEAR);
    evalPanel(`(()=>{CXUI.closeDialog();CXUI.showTab('create');document.querySelector('main').scrollTop=0;return 1})()`);
    const st = `CXUI.S`;
    wet('chọn File SRT', '#mode [data-v=srt]', `${st}.mode==='srt'&&!document.getElementById('srt-box').classList.contains('hidden')&&document.getElementById('script-box').classList.contains('hidden')||[${st}.mode]`);
    wet('quay lại Dán script', '#mode [data-v=script]', `${st}.mode==='script'&&!document.getElementById('script-box').classList.contains('hidden')||[${st}.mode]`);
    wet('chọn Transcribe', '#mode [data-v=auto]', `${st}.mode==='auto'||[${st}.mode]`);
    wet('Dán script lần nữa', '#mode [data-v=script]', `${st}.mode==='script'||[${st}.mode]`);
    // Nội dung vừa hết phải cuộn (thấp hơn khung vài px) là lúc khung cuộn UXP từng hỏng và nuốt mọi cú bấm ở vùng giữa.
    evalPanel(`(()=>{const m=document.querySelector('main'),a=document.getElementById('app');document.querySelector('#mode [data-v=auto]').click();const d=m.scrollHeight+9-m.clientHeight;a.style.height=Math.round(a.getBoundingClientRect().height+d)+'px';document.querySelector('#mode [data-v=script]').click();return 1})()`);
    sleep(400);
    for (const v of ['auto', 'script', 'srt', 'script', 'auto', 'srt', 'script']) wet('khung vừa khít → ' + v, `#mode [data-v=${v}]`, `${st}.mode==='${v}'||'vẫn '+${st}.mode`);
    evalPanel(`(()=>{document.getElementById('app').style.height='';return 1})()`);
    const hl = evalPanel(`${st}.highlight`), br = evalPanel(`${st}.breakAt`);
    wet('highlight Karaoke', '#highlight [data-v=karaoke]', `${st}.highlight==='karaoke'||[${st}.highlight]`);
    wet('highlight Không', '#highlight [data-v=none]', `${st}.highlight==='none'||[${st}.highlight]`);
    wet('highlight trả lại', `#highlight [data-v=${hl}]`, `${st}.highlight===${JSON.stringify(hl)}||[${st}.highlight]`);
    const other = br === 'rules' ? 'sentence' : 'rules';
    wet('ngắt dòng đổi', `#break [data-v=${other}]`, `${st}.breakAt===${JSON.stringify(other)}||[${st}.breakAt]`);
    wet('ngắt dòng trả lại', `#break [data-v=${br}]`, `${st}.breakAt===${JSON.stringify(br)}||[${st}.breakAt]`);
    const snap = evalPanel(`document.getElementById('snap').checked`);
    wet('checkbox Hít điểm cắt', '#snap', `document.getElementById('snap').checked===${!snap}||'vẫn '+document.getElementById('snap').checked`);
    wet('checkbox trả lại', '#snap', `document.getElementById('snap').checked===${snap}||'vẫn '+document.getElementById('snap').checked`);
    wet('tab Kiểu chữ', '.tab[data-tab=styles]', `document.getElementById('page-styles').classList.contains('on')||'không đổi tab'`);
    wet('tab Sửa chữ', '.tab[data-tab=update]', `document.getElementById('page-update').classList.contains('on')||'không đổi tab'`);
    wet('tab Tạo caption', '.tab[data-tab=create]', `document.getElementById('page-create').classList.contains('on')||'không đổi tab'`);

    // Bấm đúp thẻ kiểu / thẻ hiệu ứng → về bước 2 của Tạo caption, đúng kiểu và hiệu ứng vừa bấm.
    const at = sel => evalPanel(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;window.__caShow(e);const r=e.getBoundingClientRect();return [Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]})()`);
    const dbl = (label, sel, check) => {
      const c = at(sel); if (!Array.isArray(c)) return bad(label, sel, 'không thấy thẻ');
      tool('dbl', c[0] + OFF[0], c[1] + OFF[1]); sleep(700);
      const ok = evalPanel(check); if (ok !== true) bad(label, sel, JSON.stringify(ok)); else console.log('   ✓ ' + label);
    };
    const inCreate = `document.getElementById('page-create').classList.contains('on')`;
    evalPanel(`(()=>{CXUI.showTab('styles');document.querySelector('#lib [data-v=style]').click();return 1})()`); sleep(600);
    dbl('bấm đúp thẻ kiểu chữ', '#grid .card:nth-child(4)', `${inCreate}&&${st}.presetId===${st}.presets[3].id||[${inCreate},${st}.presetId]`);
    evalPanel(`(()=>{CXUI.showTab('styles');document.querySelector('#lib [data-v=style]').click();document.querySelector('#grid .card').click();document.querySelector('#lib [data-v=anim]').click();return 1})()`); sleep(900);
    dbl('bấm đúp thẻ hiệu ứng', '#grid .card:nth-child(3)', `${inCreate}&&!!${st}.animId||[${inCreate},${st}.animId]`);
    // Bảng chọn màu đơn: bấm và kéo bằng chuột thật, mã màu phải đổi theo.
    evalPanel(pick['13-banner']); sleep(900); evalPanel(pick['13h-button-mau-don']); sleep(900);
    const hex = `(document.querySelector('.cp-hex')||{}).value`;
    for (const [label, sel] of [['kéo ô độ đậm nhạt', '.cp-sv'], ['kéo thanh màu', '.cp-hue']]) {
      const c = at(sel), was = evalPanel(hex); if (!Array.isArray(c)) { bad(label, sel, 'không thấy'); continue; }
      tool('drag', c[0] + OFF[0] - 40, c[1] + OFF[1], c[0] + OFF[0] + 60, c[1] + OFF[1]); sleep(400);
      const now = evalPanel(hex); if (now === was) bad(label, sel, 'mã màu không đổi: ' + was); else console.log(`   ✓ ${label}: ${was} → ${now}`);
    }

    console.log('\n3. Cú bấm đầu tiên sau khi bấm ra ngoài panel (cửa sổ chính Premiere)');
    if (main) {
      evalPanel(`(()=>{document.querySelector('main').scrollTop=0;return 1})()`);
      tool('click', main.x + Math.round(main.w / 2), main.y + 10);   // thanh tiêu đề cửa sổ chính: bấm vào không làm gì
      sleep(400);
      const c = evalPanel(`(()=>{const e=document.querySelector('#mode [data-v=srt]');window.__caShow(e);const r=e.getBoundingClientRect();return [Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]})()`);
      tool('click', c[0] + OFF[0], c[1] + OFF[1]);
      sleep(300);
      const m = evalPanel(`${st}.mode`);
      console.log(m === 'srt' ? '   ✓ cú bấm đầu ăn ngay' : '   · cú bấm đầu bị Premiere nuốt (chỉ để kích hoạt cửa sổ panel nổi) — giới hạn của panel nổi, không sửa được trong panel');
      if (m === 'srt') evalPanel(`(()=>{document.querySelector('#mode [data-v=script]').click();return 1})()`);
    }
  } finally {
    evalPanel(`(()=>{if(window.__ca){window.__ca.dry=false;}return 1})()`);
    evalPanel(reset);
    restore(saved);
  }
  console.log(`\nTổng: ${issues.length} lỗi bấm.`);
};
run();
