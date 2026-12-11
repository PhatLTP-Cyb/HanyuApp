"""
Tạo file MP3 giọng đọc tiếng Trung (Microsoft Xiaoxiao) cho trang on-tap-hsk1.html.

Cách dùng (chạy trong thư mục HSK):
    python tools/tao-am-thanh.py

- Đọc dữ liệu (VOCAB, GRAMMAR, SENT, DIALOGS) ngay trong on-tap-hsk1.html bằng Node.js.
- Chỉ tạo file cho câu/từ chưa có, nên khi thêm bài mới chỉ cần chạy lại.
- Cần: Node.js, gói edge-tts (pip install edge-tts) và kết nối mạng khi tạo file.
"""
import asyncio
import hashlib
import json
import subprocess
import sys
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "on-tap-hsk1.html"
OUT = ROOT / "audio"
VOICE = "zh-CN-XiaoxiaoNeural"
RATE = "-5%"  # chậm hơn một chút cho người học

EXTRACT_JS = r"""
const fs = require('fs');
const html = fs.readFileSync(process.argv[1], 'utf8');
const start = html.indexOf('/* ================= DỮ LIỆU');
const end = html.indexOf('/* ================= TRẠNG THÁI');
if (start < 0 || end < 0) { console.error('Không tìm thấy phần dữ liệu'); process.exit(1); }
const code = html.slice(start, end) + '\n;({VOCAB, GRAMMAR, SENT, DIALOGS});';
const {VOCAB, GRAMMAR, SENT, DIALOGS} = eval(code);
const texts = new Set();
VOCAB.forEach(w => { texts.add(w.h); if (w.ex) texts.add(w.ex); });
GRAMMAR.forEach(g => g.e.forEach(e => texts.add(e[0])));
SENT.forEach(s => texts.add(s.t.join('')));
DIALOGS.forEach(d => d.lines.forEach(l => texts.add(l[1])));
texts.add('你好');
process.stdout.write(JSON.stringify([...texts]));
"""


def extract_texts():
    r = subprocess.run(["node", "-e", EXTRACT_JS, str(HTML)],
                       capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        sys.exit("Lỗi khi đọc dữ liệu: " + r.stderr)
    return json.loads(r.stdout)


def file_name(text):
    return hashlib.md5(text.encode("utf-8")).hexdigest()[:12] + ".mp3"


async def make(text, path, sem):
    async with sem:
        for attempt in range(3):
            try:
                await edge_tts.Communicate(text, VOICE, rate=RATE).save(str(path))
                return True
            except Exception as e:  # mạng chập chờn: thử lại
                if attempt == 2:
                    print(f"  ! Lỗi với «{text}»: {e}")
                    path.unlink(missing_ok=True)
                    return False
                await asyncio.sleep(2)


async def main():
    OUT.mkdir(exist_ok=True)
    texts = extract_texts()
    todo = [(t, OUT / file_name(t)) for t in texts if not (OUT / file_name(t)).exists()]
    print(f"Tổng {len(texts)} câu/từ, cần tạo mới {len(todo)} file...")
    sem = asyncio.Semaphore(4)
    results = await asyncio.gather(*(make(t, p, sem) for t, p in todo))
    manifest = {t: file_name(t) for t in texts if (OUT / file_name(t)).exists()}
    (OUT / "manifest.js").write_text(
        "// Tạo tự động bởi tools/tao-am-thanh.py, đừng sửa tay.\n"
        "window.AUDIO_FILES = " + json.dumps(manifest, ensure_ascii=False, indent=0) + ";\n",
        encoding="utf-8")
    print(f"Xong: {sum(results)} file mới, manifest có {len(manifest)}/{len(texts)} mục.")


if __name__ == "__main__":
    asyncio.run(main())
