#!/usr/bin/env python3
"""py/quantize.py — tạo model Whisper 4-bit từ bản đầy đủ có sẵn trên máy (chỉ dùng khi đóng gói, máy người dùng không cần).
   python quantize.py <thư mục model gốc> <thư mục ra>"""
import json
import pathlib
import sys

import mlx.core as mx
import mlx.nn as nn
from mlx.utils import tree_flatten
from mlx_whisper.load_models import load_model

src, out = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
q = {"group_size": 64, "bits": 4}
m = load_model(str(src), dtype=mx.float16)
m.set_dtype(mx.float16)
nn.quantize(m, **q)
out.mkdir(parents=True, exist_ok=True)
mx.save_safetensors(str(out / "weights.safetensors"), dict(tree_flatten(m.parameters())))
cfg = json.loads((src / "config.json").read_text())
cfg["quantization"] = q
(out / "config.json").write_text(json.dumps(cfg, indent=1))
