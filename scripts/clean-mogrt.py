#!/usr/bin/env python3
"""scripts/clean-mogrt.py — xoá đường dẫn riêng (/Users/…, email trong tên thư mục Drive) mà After Effects ghi vào MOGRT.
Nằm ở XMP của thumb.mp4, contentcredentialsinfo của definition.json và Report.txt trong project.aegraphic; Premiere không dùng tới.
Thay bằng chuỗi cùng độ dài nên không lệch cấu trúc file. Chạy lại bao nhiêu lần cũng được.
  python3 scripts/clean-mogrt.py           dọn assets/style và assets/mogrt
  python3 scripts/clean-mogrt.py --check   chỉ kiểm, còn sót thì báo lỗi (pack.sh gọi)"""
import io, os, re, sys, zipfile
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PATH = re.compile(rb'/Users/[^"\\\x00-\x1f<>|]*/')
MAIL = re.compile(rb'[\w.+-]+@crossian\.com')
hide = lambda m: b'/' + b'_' * (len(m.group()) - 2) + b'/'

def clean(data):
    """→ (dữ liệu sạch, số chỗ đã thay). File zip lồng trong (project.aegraphic) cũng được dọn."""
    if data[:4] == b'PK\x03\x04':
        src, out, n = zipfile.ZipFile(io.BytesIO(data)), io.BytesIO(), 0
        with zipfile.ZipFile(out, 'w') as z:
            for i in src.infolist():
                d, k = clean(src.read(i)); n += k
                z.writestr(i, d, i.compress_type, 9)
        return (out.getvalue(), n) if n else (data, 0)
    new, a = PATH.subn(hide, data)
    new, b = MAIL.subn(lambda m: b'_' * len(m.group()), new)
    assert len(new) == len(data)
    return new, a + b

bad = 0
for d in ('assets/style', 'assets/mogrt'):
    for f in sorted(os.listdir(os.path.join(ROOT, d))):
        if not f.endswith('.mogrt'): continue
        p = os.path.join(ROOT, d, f); new, n = clean(open(p, 'rb').read())
        if not n: continue
        bad += 1; print(f'  {d}/{f}: {n} chỗ')
        if '--check' not in sys.argv:
            with open(p + '.moi', 'wb') as o: o.write(new)
            os.replace(p + '.moi', p)
print(f'{bad} file có đường dẫn riêng' if bad else '✓ MOGRT không còn đường dẫn riêng')
sys.exit(1 if bad and '--check' in sys.argv else 0)
