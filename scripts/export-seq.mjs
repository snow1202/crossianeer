// scripts/export-seq.mjs <sequence nháp đang mở> <file.mov> <từ giây> <tới giây> — xuất ProRes 4444 có alpha qua panel Crossianeer.
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), [seq, out, a, b] = process.argv.slice(2);
const app = fs.readdirSync('/Applications').filter(f => /^Adobe Premiere Pro \d+$/.test(f)).sort().pop();
const epr = `/Applications/${app}/${app}.app/Contents/MediaIO/systempresets/3F3F3F3F_4D6F6F56/Apple ProRes 4444 with alpha.epr`;
const js = `(async()=>{const P=require('premierepro'),p=await P.Project.getActiveProject(),s=await p.getActiveSequence();if(s.name!==${JSON.stringify(seq)})return 'SAI SEQUENCE '+s.name;const T=x=>P.TickTime.createWithSeconds(x),run=f=>p.lockedAccess(()=>p.executeTransaction(c=>c.addAction(f()),'in out')),A=${a},B=${b};const i=()=>run(()=>s.createSetInPointAction(T(A))),o=()=>run(()=>s.createSetOutPointAction(T(B)));if(A>=(await s.getOutPoint()).seconds){o();i()}else{i();o()}const x=(await s.getInPoint()).seconds,y=(await s.getOutPoint()).seconds;if(Math.abs(x-A)>0.05||Math.abs(y-B)>0.05)return 'SAI MOC '+x+' → '+y;const r=await P.EncoderManager.getManager().exportSequence(s,P.Constants.ExportType.IMMEDIATELY,${JSON.stringify(path.resolve(out))},${JSON.stringify(epr)},false);return 'xuat '+r})()`;
// Đặt In rồi Out thành hai lần riêng và đọc lại: gộp một lần thì Premiere xoá điểm In khi mốc mới nằm trước mốc cũ, và xuất từ đầu sequence.
const said = execFileSync('node', [path.join(ROOT, 'scripts/uxp-load.mjs'), 'eval', js], { encoding: 'utf8', timeout: 1500000 }).trim().split('\n').pop();
console.log(said); if (/SAI/.test(said)) process.exit(1);
// Đoạn dài: lệnh trong panel hết giờ trước khi Premiere xuất xong → chờ tới khi file đọc được và đủ độ dài.
const len = () => { try { return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch (e) { return 0; } };
for (let k = 0; k < 600 && len() < b - a - 0.1; k++) await new Promise(r => setTimeout(r, 2000));
const got = len(), ok = Math.abs(got - (b - a)) < 0.2; console.log(ok ? 'đủ ' + got + ' giây' : 'SAI ĐỘ DÀI: ' + got + '/' + (b - a) + ' giây'); process.exit(ok ? 0 : 1);
