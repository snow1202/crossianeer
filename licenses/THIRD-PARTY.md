# Thành phần của bên thứ ba đi kèm Crossianeer

| Thành phần | Giấy phép | Nguồn |
|---|---|---|
| FFmpeg 7.1 (bản dựng tĩnh, có x264, x265) | GPL v2 trở lên ([GPLv2](GPLv2.txt), [GPLv3](GPLv3.txt)) | https://ffmpeg.org/download.html · https://github.com/imageio/imageio-binaries |
| Node.js 24.14.0 | MIT | https://github.com/nodejs/node |
| Python 3.12 (python-build-standalone) | PSF License | https://github.com/astral-sh/python-build-standalone |
| MLX, mlx-whisper | MIT | https://github.com/ml-explore |
| Whisper large-v3-turbo (nén 4-bit) | MIT | https://github.com/openai/whisper |
| Các gói Python khác | giấy phép nằm trong `runtime/python/lib/python3.12/site-packages/*.dist-info` | https://pypi.org |
| Font Montserrat, Heebo, Inter, DM Serif Display | [SIL Open Font License 1.1](OFL.txt) | https://fonts.google.com |

FFmpeg được gọi như một chương trình riêng, không liên kết vào mã của Crossianeer.
