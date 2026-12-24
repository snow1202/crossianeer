// scripts/ui-audit.mjs — test giao diện panel Crossianeer NGAY TRONG Premiere (UXP thật, không phải trình duyệt).
// Dựng từng trạng thái khó (script rất dài, kết quả dài, lỗi dài, hộp thoại, panel hẹp/thấp…) qua window.CXUI,
// quét hình học (chữ bị cắt, khung đè nhau, phần tử lòi khỏi khung, tràn ngang) và chụp ảnh cửa sổ panel.
//   node scripts/ui-audit.mjs <thư mục ảnh> [lọc cảnh | -] [rong|vua|hep]   → in danh sách lỗi, ghi ảnh <tên trạng thái>.png
// ĐỪNG ngắt giữa chừng: dữ liệu thật trong panel (từ điển, script) chỉ được trả lại ở cuối. Muốn nhanh thì chia theo cảnh / cỡ.
// Cần: Premiere mở, panel đã nạp (bash scripts/dev.sh panel), app "Adobe UXP Developer Tools" mở.
// Không ghi gì vào project / timeline. Xong thì nạp lại panel để xoá trạng thái giả.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'tmp', 'ui-audit'));

function evalPanel(expr) {
  const out = execFileSync('node', [path.join(ROOT, 'scripts/uxp-load.mjs'), 'eval', expr], { encoding: 'utf8', timeout: 60000 });
  const last = out.trim().split('\n').pop();
  try { return JSON.parse(last); } catch { return last; }
}
function panelWindow() {
  for (let k = 0; k < 8; k++) { const w = panelWindowOnce(); if (!w.name) return w; execFileSync('sleep', ['1']); }   // panel vừa nạp lại: cửa sổ nổi có thể chưa liệt kê
  const w = panelWindowOnce();
  if (w.name) console.log('⚠⚠ KHÔNG THẤY CỬA SỔ PANEL NỔI — ảnh chụp là cả cửa sổ Premiere, không dùng để soi giao diện được.');
  return w;
}
function panelWindowOnce() {
  const out = execFileSync('swift', [path.join(ROOT, 'scripts/winid.swift')], { encoding: 'utf8', timeout: 120000 });
  const rows = out.trim().split('\n').filter(Boolean).map(l => { const [id, x, y, w, h, ...n] = l.split(' '); return { id, w: +w, h: +h, name: n.join(' ') }; });
  // Cửa sổ có độ rộng khớp #app của panel (panel nổi = cửa sổ không tên); không thấy thì cửa sổ chính.
  let app = [0, 0];
  for (let k = 0; k < 10 && !(Array.isArray(app) && app[0] > 0); k++) app = evalPanel(`(()=>{const b=document.getElementById('app').getBoundingClientRect();return [Math.round(b.width),Math.round(b.height)]})()`);   // panel vừa nạp lại có thể báo 0
  const aw = Array.isArray(app) ? app[0] : 0;
  const float = rows.filter(r => !r.name && r.w >= 200 && r.h >= 200).sort((a, b) => Math.abs(a.w - aw) - Math.abs(b.w - aw));
  // Chỉ có một cửa sổ nổi thì đó là panel (người dùng có thể đã kéo đổi cỡ).
  if (float.length === 1 || (float[0] && Math.abs(float[0].w - aw) <= 8)) return float[0];
  return rows.find(r => r.name) || rows[0];
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Chạy trong panel: trả danh sách lỗi hình học của phần đang hiện.
const CHECK = `(() => {
  const app = document.getElementById('app').getBoundingClientRect();
  const R = e => e.getBoundingClientRect();
  // UXP vẫn trả kích thước cho phần tử display:none → xét cả chuỗi cha.
  const vis = e => { const r = R(e); if (!(r.width > 0 && r.height > 0)) return false; for (let x = e; x && x !== document.body; x = x.parentElement) { if ((getComputedStyle(x).display || '') === 'none' || (x.classList && x.classList.contains('hidden'))) return false; } return true; };
  const name = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/).join('.') : '');
  const txt = e => (e.textContent || e.value || '').trim().replace(/\\s+/g, ' ').slice(0, 40);
  const cs = e => { try { return getComputedStyle(e); } catch (x) { return {}; } };
  const scrolls = e => { const s = cs(e); return /auto|scroll/.test((s.overflowY || '') + (s.overflowX || '') + (s.overflow || '')); };
  const fixed = e => /fixed|absolute/.test(cs(e).position || '');
  const issues = [];
  const all = [...document.querySelectorAll('#app *, .overlay:not(.hidden) *, .toast:not(.hidden), .tip:not(.hidden)')].filter(vis).filter(e => !e.classList.contains('spr') && !(e.parentElement && e.parentElement.closest('.nat')));   // .spr: ảnh hover to hơn ô nhưng ô đã cắt phần thừa
  for (const e of all) {
    const r = R(e);
    if (r.right > app.right + 1 || r.left < app.left - 1) issues.push(['tràn ngang khỏi panel', name(e), txt(e), Math.round(r.left) + '→' + Math.round(r.right) + ' / ' + Math.round(app.right)]);
    const p = e.parentElement;
    if (p && !fixed(e) && !scrolls(p) && vis(p)) {
      const q = R(p);
      if (r.right > q.right + 1.5 || r.left < q.left - 1.5) issues.push(['lòi ngang khỏi khung cha', name(e), txt(e), 'con ' + Math.round(r.left) + '→' + Math.round(r.right) + ', cha ' + Math.round(q.left) + '→' + Math.round(q.right) + ' ' + name(p)]);
      if (r.bottom > q.bottom + 1.5) issues.push(['lòi dọc khỏi khung cha', name(e), txt(e), 'đáy ' + Math.round(r.bottom) + ' > ' + Math.round(q.bottom) + ' ' + name(p)]);
    }
    const hasText = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    // Chữ rời đứng cạnh một <span> bị ép nhỏ: UXP vẽ đè lên nhau mà khung của hai bên không báo gì.
    if (hasText) for (const k of e.children) if (vis(k) && /ellipsis/.test(cs(k).textOverflow || '')) issues.push(['chữ rời bị phần bên cạnh đè', name(e), txt(e), name(k) + ' tự co nhỏ được, bọc phần chữ rời vào một span']);
    if (hasText && e.scrollWidth > e.clientWidth + 1 && !/ellipsis/.test(cs(e).textOverflow || '')) issues.push(['chữ bị cắt', name(e), txt(e), e.scrollWidth + ' > ' + e.clientWidth]);
  }
  for (const p of all.concat([document.getElementById('app')])) {
    const kids = [...p.children].filter(k => vis(k) && !fixed(k));
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const a = R(kids[i]), b = R(kids[j]);
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const on = kids[i].classList.contains('on') || kids[j].classList.contains('on');   // nút đang chọn: đè 1px cũng che viền tím
      if (on ? (w > 0.5 && h > 0.5) : (w > 1.5 && h > 1.5)) issues.push(['đè nhau', name(kids[i]), name(kids[j]), Math.round(w) + '×' + Math.round(h) + ' trong ' + name(p)]);
    }
  }
  // Căn giữa: con của hàng flex align-items:center phải cùng tâm dọc (lệch >1.5px là thấy bằng mắt).
  for (const p of all) {
    if (cs(p).display !== 'flex' || cs(p).alignItems !== 'center' || cs(p).flexDirection === 'column') continue;
    const kids = [...p.children].filter(k => vis(k) && !fixed(k) && R(k).height <= 40);
    if (kids.length < 2) continue;
    const c0 = R(kids[0]).top + R(kids[0]).height / 2;
    for (const k of kids.slice(1)) { const c = R(k).top + R(k).height / 2; if (Math.abs(c - c0) > 1.5) if (!p.classList.contains('cp-foot')) issues.push(['lệch tâm dọc', name(kids[0]), name(k), (c - c0).toFixed(1) + 'px trong ' + name(p)]); }
  }
  // Hàng nút chữ cạnh dòng nhắc (script-bar): các nút cùng tâm, và tâm dòng đầu của chữ nhắc trùng tâm nút.
  for (const bar of all.filter(e => e.classList && e.classList.contains('script-bar'))) {
    const btns = [...bar.children].filter(k => vis(k) && k.classList.contains('btn'));
    const hint = [...bar.children].find(k => vis(k) && k.classList.contains('hint') && txt(k));
    const cen = k => R(k).top + R(k).height / 2;
    btns.slice(1).forEach(b => { if (Math.abs(cen(b) - cen(btns[0])) > 1) issues.push(['nút chữ lệch nhau', name(btns[0]), name(b), (cen(b) - cen(btns[0])).toFixed(1) + 'px']); });
    if (hint && btns[0]) { const lh = parseFloat(cs(hint).lineHeight) || 16, c = R(hint).top + lh / 2; if (Math.abs(c - cen(btns[0])) > 1.5) issues.push(['chữ nhắc lệch nút', name(hint), name(btns[0]), (c - cen(btns[0])).toFixed(1) + 'px']); }
  }
  // Ô nhập native bị khung cuộn cắt hình nhưng phần bị cắt vẫn nhận chuột → phải bị ẩn (main.js clipNatives).
  for (const n of all.filter(e => /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) && vis(e) && (e.style.visibility || '') !== 'hidden')) {
    const r = R(n);
    for (let p = n.parentElement; p && p !== document.body; p = p.parentElement) {
      if (!/auto|scroll|hidden/.test((cs(p).overflowY || '') + (cs(p).overflow || ''))) continue;
      const q = R(p);
      if (r.top < q.top - 1 || r.bottom > q.bottom + 1) { issues.push(['ô nhập native thò ra ngoài khung cuộn (cướp cú bấm nút bên cạnh)', name(n), txt(n), Math.round(r.top) + '–' + Math.round(r.bottom) + ' ngoài ' + Math.round(q.top) + '–' + Math.round(q.bottom)]); break; }
    }
  }
  // Ẩn rồi thì phải có hình thế chỗ, không thì người dùng thấy ô biến mất khi cuộn.
  for (const b of ['main', '#dlg-body', '.gfx-set'].map(x => document.querySelector(x)).filter(x => x && vis(x))) for (const n of b.querySelectorAll('input, select, textarea')) {
    if ((n.style.visibility || '') !== 'hidden' || !vis(n)) continue;
    const r = R(n), q = R(b);
    if (r.top < q.bottom - 2 && r.bottom > q.top + 2 && !(n.cxNat && n.cxNat.parentElement)) issues.push(['ô nhập biến mất khi bị khung cuộn cắt ngang', name(n)]);
  }
  // Hộp thoại: UXP vẽ viền theo max-height nhưng báo khung theo nội dung → nút Lưu/Đóng lòi ra mà khung không báo.
  for (const d of all.filter(e => e.classList && e.classList.contains('dialog'))) {
    const mh = parseFloat(cs(d).maxHeight), ov = R(d.parentElement).height;
    const lim = /%/.test(cs(d).maxHeight || '') ? ov * mh / 100 : (mh || ov);
    if (R(d).height > lim + 2) issues.push(['hộp thoại cao quá max-height', name(d), '', Math.round(R(d).height) + ' > ' + Math.round(lim)]);
  }
  // Checkbox native của UXP: to, lệch chữ, dính viền ô nhập → phải dùng .cb tự vẽ.
  all.filter(e => e.tagName === 'INPUT' && e.type === 'checkbox').forEach(e => issues.push(['checkbox native', name(e), '', 'dùng div.cb role=checkbox']));
  const seen = new Set();
  return issues.filter(x => { const k = x.join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
})()`;

const PARA = 'My friend stopped me at book club. Did you lose weight? Something is different. Nope, same me. New bra. One pull and *THIS* is what she noticed. FormaLift lifts the look of sagging breasts with just one gentle pull! Get it now at *69% OFF*, just $21.99!';
const LONG_WORD = 'https://www.formalift.com/products/formalift-bra?utm_source=facebook&utm_campaign=' + 'x'.repeat(160);
const LONG_VI = 'Liệu trình trẻ hoá da bằng công nghệ HIFU thế hệ mới giúp nâng cơ, xoá nhăn, săn chắc da mặt chỉ sau một lần điều trị duy nhất tại Seoul Spa';
const SCRIPT = Array.from({ length: 150 }, (_, i) => i === 3 ? LONG_WORD : i === 7 ? LONG_VI : 'Dòng script số ' + (i + 1) + ' với *từ khoá* ở giữa').join('\\n');
const CUES = Array.from({ length: 60 }, (_, i) => ({ start: i * 1.7, end: i * 1.7 + 1.6, text: i === 2 ? LONG_WORD : i === 5 ? LONG_VI : 'Caption số ' + (i + 1) + ' and THIS is what she noticed', warn: i === 9 ? 'extra' : undefined }));
const FAKE = JSON.stringify({ cues: CUES, clips: CUES.map((c, i) => ({ cue: i, start: c.start, selStart: i % 4 === 0 ? 2 : 0, selRange: 1 })), stats: { matchPct: 83 }, missing: [{ text: LONG_VI }, { text: 'Grab yours before this clearance sale ends.' }], extra: [1, 2, 3] });
const PRESETS = JSON.stringify(Array.from({ length: 26 }, (_, i) => ({ id: 'p' + i, name: i === 1 ? 'Kiểu chữ có tên rất rất dài cho ngành Spa thẩm mỹ cao cấp' : 'Kiểu ' + (i + 1), ok: i !== 4, errors: ['thiếu ô "Gradient Start" trong MOGRT Text All-In-One v7'], category: [['clean', 'sale', 'spa', 'hook'][i % 4]], values: {} })));
const ERR = 'Không đặt được clip: Premiere báo lỗi khi importMGT "/Users/editor/Library/CloudStorage/GoogleDrive/Shared drives/CPM. Content Storage/10. Creative Team/Video Editor Team/3. Team 3/MOGRT/Text All-In-One v7.mogrt" — kiểm tra file còn tồn tại và Drive đã tải về máy chưa, rồi thử lại.';

const reset = `(()=>{const g=localStorage.getItem('cx.gl.audit');if(g!==null){localStorage.setItem('cx.glossary',g);localStorage.removeItem('cx.gl.audit');}document.body.style.width='';document.getElementById('app').style.height='';CXUI.closeDialog();document.getElementById('toast').className='toast hidden';document.getElementById('tip').className='tip hidden';document.querySelector('main').scrollTop=0;CXUI.fit();CXUI.showTab('create');return 1})()`;
const resize = (w, h) => `(()=>{document.body.style.width='${w}px';document.getElementById('app').style.height='${h}px';CXUI.fit();return document.body.className})()`;
const SMALL = { vua: [460, 540], hep: [320, 440] };   // vua: vừa quá ngưỡng .narrow, còn cột Công cụ bên phải → vùng chính hẹp nhất

const SCENES = [
  ['01-tao-trong', `CXUI.showTab('create')`],
  ['02-script-dai', `(()=>{const s=document.getElementById('script');s.value="${SCRIPT}";s.dispatchEvent(new Event('input'));return Math.round(s.getBoundingClientRect().height)})()`],
  ['02b-doan-lien-chua-ngat', `(()=>{const s=document.getElementById('script');s.value=${JSON.stringify(PARA)};s.dispatchEvent(new Event('input'));document.getElementById('undo-split').classList.remove('hidden');return document.getElementById('script-count').textContent})()`],
  ['02c-transcribe', `(async()=>{CXUI.showTab('create');document.querySelector('#mode [data-v=auto]').click();await new Promise(r=>setTimeout(r,300));document.querySelector('main').scrollTop=0;return !document.getElementById('row-export').classList.contains('hidden')})()`],
  ['03-cuon-giua', `(()=>{document.querySelector('main').scrollTop=90;return 1})()`],
  ['04-ket-qua-dai', `(()=>{CXUI.progress(3);CXUI.renderResult(${FAKE},'Script chỉ khớp 43% với giọng nói — kiểm tra đã chọn đúng track voice và đúng script chưa. Chưa đặt gì lên timeline. <span role="button" tabindex="0" class="btn small" id="force">Vẫn đặt</span>');const m=document.querySelector('main');m.scrollTop=m.scrollHeight-m.clientHeight;return 1})()`],
  ['05-loi-dai', `(()=>{CXUI.toast(${JSON.stringify(ERR)},true);return 1})()`],
  ['06-huong-dan', `(()=>{document.getElementById('toast').className='toast hidden';document.getElementById('open-help').click();return 1})()`],
  ['07-tu-dien', `(()=>{CXUI.closeDialog();if(localStorage.getItem('cx.gl.audit')===null)localStorage.setItem('cx.gl.audit',localStorage.getItem('cx.glossary')||'');localStorage.setItem('cx.glossary', Array.from({length:22},(_, i)=>(i===2?'Seoul Spa Thẩm Mỹ Viện Quốc Tế Cao Cấp':'FormaLift'+i)+' = Form-A-Lift, forma lift, for my lift, formal lift'+(i===4?', '+'x'.repeat(80):'')).join('\\n'));document.getElementById('open-glossary').click();return document.querySelectorAll('#gl-rows .gl-row').length})()`, 700],
  ['07b-tu-dien-cuon-cuoi', `(()=>{const d=document.getElementById('dlg-body');d.scrollTop=d.scrollHeight-d.clientHeight;document.getElementById('gl-add').click();return document.querySelectorAll('#gl-rows .gl-row').length})()`, 600],
  ['08-kieu-chu', `(()=>{CXUI.closeDialog();CXUI.S.presets=${PRESETS};CXUI.S.presetId='p1';CXUI.S.lib='style';CXUI.showTab('styles');return 1})()`],
  ['08b-hieu-ung', `(async()=>{CXUI.closeDialog();await CXUI.loadPresets();const S=CXUI.S;S.presetId='text-aio-goc';S.animId='40';S.lib='anim';CXUI.showTab('styles');CXUI.renderGrid();const c=document.querySelectorAll('#grid .card')[4];const a=S.presets.find(x=>x.id==='text-aio-goc').anims.find(x=>x.id===c.getAttribute('data-id'));CXUI.startPlay(c,a);return document.querySelectorAll('#grid .card').length})()`, 900],
  ['08c-hieu-ung-mot-kieu', `(()=>{CXUI.stopPlay();const S=CXUI.S;S.presetId='ba-lop';S.animId='41';CXUI.renderGrid();return document.querySelectorAll('#grid .card').length})()`],
  ['08h-thong-so-mau', `(()=>{const S=CXUI.S;S.presetId='nhan-trang';S.animId='42';S.colors={};S.parOpen=false;CXUI.showTab('create');CXUI.summary();document.getElementById('par-open').click();document.querySelector('#par-list .sw').click();const m=document.querySelector('main');m.scrollTop=m.scrollHeight-m.clientHeight;return document.getElementById('par-seg').textContent+' / '+document.querySelectorAll('#par-list .prow').length})()`, 700],
  ['08i-thong-so-da-chinh', `(()=>{const S=CXUI.S;S.colors={'nhan-trang':{over:{'Base Font Size':90,'Box Color':'#ff3366'}}};document.querySelector('#par-seg [data-g=box]').click();CXUI.summary();return document.getElementById('par-open').textContent})()`, 700],
  ['08j-thong-so-xong', `(()=>{const S=CXUI.S;S.colors={};document.getElementById('par-open').click();CXUI.summary();document.querySelector('main').scrollTop=0;return document.getElementById('par-box').classList.contains('hidden')})()`],
  ['08d-kieu-that', `(async()=>{CXUI.stopPlay();CXUI.showTab('styles');CXUI.S.lib='style';CXUI.S.presets=await CX.presets().then(r=>r.presets);CXUI.S.chip='all';CXUI.S.presetId='khoi-ngoc';CXUI.renderGrid();return document.querySelectorAll('#grid .card img').length})()`, 900],
  ['08f-kieu-dang-dung', `(async()=>{CXUI.S.presets=await CX.presets().then(r=>r.presets);CXUI.S.presetId='nhan-trang';CXUI.summary();CXUI.showTab('create');document.querySelector('main').scrollTop=0;return document.querySelectorAll('#style-mini img').length})()`, 900],
  ['08e-replace-menu', `(()=>{CXUI.showTab('styles');CXUI.stopPlay();CXUI.S.chip='all';CXUI.S.lib='style';CXUI.renderGrid();const m=document.getElementById('replace-menu');if(m.classList.contains('hidden'))document.getElementById('replace-more').click();return document.querySelectorAll('#replace-track option').length})()`, 1500],
  ['08g-gradient', `(()=>{const S=CXUI.S,id=S.presetId||(S.presets[0]||{}).id;CXUI.showTab('create');S.colors={};S.colors[id]={hl:{c:['#264653','#E76F51'],p:'t2'},box:{c:['#FF512F','#DD2476'],p:'g32'}};CXUI.summary();CXUI.openGrad(true);document.querySelector('main').scrollTop=0;document.querySelector('main').scrollTop=document.getElementById('grad-open').getBoundingClientRect().top-110;return document.querySelectorAll('.card.grad').length})()`],
  ['08g2-gradient-hang-nut', `(()=>{const m=document.querySelector('main');m.scrollTop=0;m.scrollTop=Math.min(m.scrollHeight-m.clientHeight,document.getElementById('grad-act').getBoundingClientRect().bottom-m.getBoundingClientRect().bottom+20);return document.getElementById('grad-act').textContent.trim().replace(/\\s+/g,' ')})()`],
  ['09-cap-nhat', `(()=>{if(!document.getElementById('replace-menu').classList.contains('hidden'))document.getElementById('replace-more').click();CXUI.stopPlay();CXUI.S.chip='all';CXUI.S.lib='style';CXUI.S.animId=localStorage.getItem('cx.anim')||'';CXUI.renderGrid();CXUI.S.drafts={};CXUI.S.edit={sequence:'Sequence giả có tên dài để thử xuống dòng 2027',other:0,rows:${JSON.stringify(CUES.map((c, i) => ({ track: i < 20 ? 2 : 3, start: c.start, end: c.end, text: c.text, show: c.text, clips: [] })))}};CXUI.renderEdit();CXUI.showTab('update',true);return 1})()`],
  ['13-banner', `(async()=>{CXBanner.G.kind='banner';CXBanner.G.chip='all';CXBanner.G.id.banner='banner:christmas-dark';CXBanner.G.data=await CX.graphics();CXBanner.G.data.mine=[];CXUI.showTab('banner',true);return document.querySelectorAll('#gfx-grid .card').length})()`, 1200],
  ['13b-banner-cua-team', `(()=>{const G=CXBanner.G;G.data.mine=[{id:'u000000000000',name:'flash-sale-black-friday-2027-ban-chinh-thuc-v2.png',kind:'image',shared:true},{id:'u000000000001',name:'b.mogrt',kind:'mogrt',shared:false}];G.id.banner='mine:u000000000000';G.chip='mine';CXBanner.render();return document.querySelectorAll('#gfx-grid .card').length})()`],
  ['13c-button-gradient', `(()=>{CXUI.showTab('banner',true);const G=CXBanner.G;G.kind='button';G.id.button='button:gradient';CXBanner.render();return document.querySelectorAll('#gfx-grid .card').length})()`, 1200],
  ['13e-button-mo-thiet-lap', `(()=>{CXUI.showTab('banner',true);const G=CXBanner.G;G.kind='button';G.id.button='button:gradient';G.open=true;CXBanner.render();CXBanner.fit();return document.querySelector('.gfx-set').style.maxHeight})()`, 600],
  ['08e-hai-tab-con', `(()=>{const S=CXUI.S;S.lib='style';S.animId='40';CXUI.showTab('styles',true);return document.getElementById('lib').textContent.trim().replace(/\\s+/g,' ')})()`, 700],
  ['07z-dung-kieu', `(async()=>{CXUI.showTab('styles',true);await new Promise(r=>setTimeout(r,300));document.getElementById('use-style').click();await new Promise(r=>setTimeout(r,400));return document.querySelector('.tab.on').getAttribute('data-tab')})()`, 500],
  ['13h-button-mau-don', `(()=>{CXUI.showTab('banner',true);const G=CXBanner.G;G.kind='button';G.id.button='button:shine-sweep';G.open=true;G.colorOpen=false;G.set.button.color='#0aff24';CXBanner.render();CXBanner.fit();document.querySelector('#g-color .own').click();return document.querySelector('#gc-box .cp-hex').value})()`, 900],
  ['13g-button-bang-gradient', `(()=>{CXUI.showTab('banner',true);const G=CXBanner.G;G.kind='button';G.id.button='button:gradient';G.open=true;G.gradOpen=true;CXBanner.render();CXBanner.fit();return document.querySelectorAll('#gb-list .card').length})()`, 900],
  ['13f-banner-mo-thiet-lap', `(()=>{CXUI.showTab('banner',true);const G=CXBanner.G;G.kind='banner';G.open=true;G.gradOpen=false;CXBanner.render();CXBanner.fit();return 1})()`, 600],
  ['13d-button-hover', `(()=>{CXUI.showTab('banner',true);const G=CXBanner.G;G.open=false;G.kind='button';G.id.button='button:gold-metallic';CXBanner.render();const c=document.querySelectorAll('#gfx-grid .card')[1];c.dispatchEvent(new MouseEvent('mouseenter'));return !!CXUI.S.play})()`, 1200],
  ['11-tooltip-tab-tren-o-tim', `(()=>{CXUI.showTab('styles');document.querySelector('.tab').dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));return 1})()`, 900],
  ['12-tooltip-tren-o-script', `(()=>{CXUI.showTab('create');document.querySelector('main').scrollTop=0;document.querySelector('#mode [data-v=auto]').dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));return 1})()`, 900],
  ['10-tooltip-mep-phai', `(()=>{CXUI.showTab('create');const b=document.getElementById('sync-all')||document.getElementById('open-help');b.dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));return 1})()`, 900],
];

// Nạp lại panel (xoá mọi trạng thái giả trong bộ nhớ) rồi trả localStorage + script của người dùng.
function restore(saved) {
  let st = null; try { st = JSON.parse(saved); } catch { st = null; }
  if (!st) { console.log('⚠ Không lưu được trạng thái panel trước khi test — kiểm tra panel bằng mắt.'); return; }
  const lsJs = `(()=>{const want=${JSON.stringify(st.ls)};Object.keys(localStorage).forEach(k=>{if(!(k in want))localStorage.removeItem(k)});Object.keys(want).forEach(k=>localStorage.setItem(k,want[k]));return 1})()`;
  evalPanel(lsJs);
  execFileSync('node', [path.join(ROOT, 'scripts/uxp-load.mjs'), 'load', path.join(ROOT, 'plugin')], { encoding: 'utf8', timeout: 60000 });
  for (let k = 0; k < 20; k++) { if (evalPanel(`typeof CXUI`) === 'object') break; execFileSync('sleep', ['0.5']); }
  evalPanel(`(()=>{const s=document.getElementById('script');s.value=${JSON.stringify(st.script)};s.dispatchEvent(new Event('input'));return 1})()`);
  console.log('Đã trả panel về trạng thái trước khi test.');
}

const run = async () => {
  if (evalPanel('typeof CXUI') !== 'object') { console.log('⚠⚠ JS của panel không chạy (window.CXUI không có) — panel đang hỏng, xem console trong UXP Developer Tools.'); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  const win = panelWindow();
  console.log('Cửa sổ panel:', win);
  if (win.name && !process.env.CX_DOCK) { console.log('Dừng: panel không nổi thì ảnh vô dụng. Bấm vào Premiere để panel hiện lại, hoặc đặt CX_DOCK=1 nếu chỉ cần số đo.'); process.exit(1); }
  // Lưu trạng thái thật của người dùng (script, localStorage) để trả lại y nguyên khi test xong — các cảnh test bơm
  // dữ liệu giả (lỗi giả, kết quả giả, preset giả) vào panel, không được để sót lại.
  const saved = evalPanel(`JSON.stringify({script:document.getElementById('script').value,ls:Object.fromEntries(Object.keys(localStorage).map(k=>[k,localStorage.getItem(k)]))})`);
  evalPanel(reset);
  let total = 0;
  const only = process.argv[3], sizes = ['rong', 'vua', 'hep'].filter(v => !process.argv[4] || v === process.argv[4]);
  for (const variant of sizes) {
    if (SMALL[variant]) { evalPanel(reset); console.log('— Giả lập panel ' + SMALL[variant].join('×') + ':', evalPanel(resize(...SMALL[variant]))); }
    for (const [nm, setup, wait] of SCENES.filter(x => !only || only === '-' || new RegExp(only).test(x[0]))) {
      const ok = evalPanel(setup);
      await sleep(wait || 400);
      const issues = evalPanel(CHECK);
      const file = path.join(OUT, variant + '-' + nm + '.png');
      execFileSync('screencapture', ['-x', '-o', '-l', win.id, file]);
      const list = Array.isArray(issues) ? issues : [['không chạy được kiểm tra', String(issues)]];
      total += list.length;
      console.log(`\n[${variant}] ${nm}  (setup → ${JSON.stringify(ok)})  ${list.length ? list.length + ' lỗi' : 'OK'}`);
      list.slice(0, 25).forEach(x => console.log('   · ' + x.join(' | ')));
    }
  }
  evalPanel(reset);
  restore(saved);
  console.log(`\nTổng: ${total} lỗi. Ảnh: ${OUT}`);
};
// Chạy trực tiếp thì test; import (scripts/click-audit.mjs) thì chỉ lấy các cảnh và hàm dùng chung.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run();
export { SCENES, CHECK, reset, evalPanel, restore };
