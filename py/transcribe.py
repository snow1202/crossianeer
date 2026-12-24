#!/usr/bin/env python3
"""py/transcribe.py — mlx-whisper → JSON từ kèm thời gian (Crossianeer)."""
import argparse
import json
import sys


def light():
    """mlx-whisper chỉ cần numba và scipy cho hai hàm căn giờ từng từ (khoảng 60 MB tải về). Thay bằng numpy, kết quả như nhau."""
    import types
    import numpy as np

    def medfilt(x, kernel_size):
        w = kernel_size[-1]
        p = np.pad(x, [(0, 0)] * (x.ndim - 1) + [(w // 2, w // 2)])
        return np.median(np.lib.stride_tricks.sliding_window_view(p, w, axis=-1), axis=-1).astype(x.dtype)

    def dtw(x):
        # Đi theo đường chéo: mọi ô trên một đường chéo không phụ thuộc nhau nên tính một lượt.
        n, m = x.shape
        cost = np.full((n + 1, m + 1), np.inf, dtype=np.float32)
        trace = np.full((n + 1, m + 1), 2, dtype=np.int8)
        cost[0, 0] = 0
        for d in range(2, n + m + 1):
            i = np.arange(max(1, d - m), min(n, d - 1) + 1)
            j = d - i
            c0, c1, c2 = cost[i - 1, j - 1], cost[i - 1, j], cost[i, j - 1]
            t = np.where((c0 < c1) & (c0 < c2), 0, np.where((c1 < c0) & (c1 < c2), 1, 2))
            cost[i, j] = x[i - 1, j - 1] + np.choose(t, (c0, c1, c2))
            trace[i, j] = t
        trace[0, :] = 2
        trace[:, 0] = 1
        i, j, out = n, m, []
        while i > 0 or j > 0:
            out.append((i - 1, j - 1))
            t = trace[i, j]
            i, j = i - (t != 2), j - (t != 1)
        return np.array(out)[::-1].T

    scipy, signal, numba = types.ModuleType("scipy"), types.ModuleType("scipy.signal"), types.ModuleType("numba")
    signal.medfilt = medfilt
    scipy.signal = signal
    numba.jit = lambda *a, **k: (lambda f: f)
    sys.modules.update({"scipy": scipy, "scipy.signal": signal, "numba": numba})
    import mlx_whisper.timing as timing
    timing.dtw_cpu = dtw


def main():
    if sys.argv[1:] == ["--check"]:  # bộ cài hỏi: thư viện đã đủ chưa
        light()
        import mlx_whisper  # noqa: F401
        return
    ap = argparse.ArgumentParser()
    ap.add_argument("audio")
    ap.add_argument("--out", required=True)
    ap.add_argument("--model", default="mlx-community/whisper-large-v3-turbo-q4")
    ap.add_argument("--language", default=None)
    ap.add_argument("--prompt", default=None)
    a = ap.parse_args()

    light()
    import mlx_whisper

    r = mlx_whisper.transcribe(
        a.audio,
        path_or_hf_repo=a.model,
        language=a.language,
        word_timestamps=True,
        initial_prompt=a.prompt,
        verbose=None,
    )
    segs = [
        {"start": s["start"], "end": s["end"], "text": s["text"], "words": s.get("words", [])}
        for s in r["segments"]
    ]
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump({"language": r.get("language"), "segments": segs}, f, ensure_ascii=False)


if __name__ == "__main__":
    main()
