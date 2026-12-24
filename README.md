<h1 align="center">Crossianeer</h1>
<p align="center"><b>Panel Premiere Pro: dán script hoặc để máy tự nghe, caption tự lên timeline đúng nhịp nói.</b><br/>
Bản dùng thử nội bộ, rất mong mọi người góp ý.</p>
<p align="center"><img src="media/styles.gif" alt="12 trong 31 Style chữ của Crossianeer" width="780" /></p>

## Làm được gì

- **Caption từ script:** dán script, Crossianeer nghe track voice rồi đặt từng câu đúng lúc. Chữ và chính tả giữ y như script.
- **Transcribe:** không có script thì máy tự nghe và viết ra chữ (tiếng Anh, tiếng Việt). Xuất được file `.srt`.
- **File SRT:** có sẵn `.srt` hoặc `.vtt` thì nạp thẳng vào.
- **31 Style chữ:** mỗi Style có animation riêng, rê chuột lên là xem được chuyển động. Đổi được màu, cỡ, viền, box và 124 gradient.
- **Của tôi:** chỉnh thông số, gradient ưng ý thì bấm **Lưu vào Của tôi** để thành Style riêng. Chỉ nằm trên máy bạn, cập nhật không mất.
- **Highlight:** bọc từ trong `*dấu sao*` để nhấn (Keyword), hoặc cho highlight chạy theo từng từ (Karaoke). Dùng được với 16 Style; 15 Style còn lại có thiết kế cố định, panel tự khoá hai nút này.
- **Replace:** đổi Style cho caption đã có mà vẫn giữ chữ, timing và vị trí.
- **Sửa chữ:** sửa chữ của mọi caption trên sequence ngay trong panel.
- **Banner và Button:** 18 banner sale (Christmas, Black Friday, New Year…) và 7 nút CTA có animation. Thêm được banner PNG của riêng bạn.

<p align="center"><img src="media/panel.png" alt="Tab Kiểu chữ và tab Banner" width="720" /></p>

## Cài đặt

Cần: Mac chip Apple (M1 trở lên), macOS 15 trở lên, Premiere Pro 2027 trở lên, ổ đĩa trống 4 GB.

1. Mở app **Terminal**, dán lệnh này rồi bấm Enter:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/snow1202/crossianeer/main/web-install.sh | bash
   ```

2. Chờ tới khi thấy chữ **Xong**. Lần đầu phải tải khoảng 550 MB.
3. Thoát hẳn Premiere (Cmd+Q), mở lại, vào **Window → UXP Plugins → Crossianeer**.

**Cập nhật:** có bản mới thì góc dưới panel hiện nút **Cập nhật**, bấm rồi mở lại Premiere là xong. Bản 0.6.3 trở về trước chưa có nút này: chạy lại đúng lệnh trên. Lần sau thường chỉ tải khoảng 30 MB.

<details><summary>Cài bằng file zip, không cần mạng</summary>

1. Tải [Crossianeer.zip](https://github.com/snow1202/crossianeer/releases/latest/download/Crossianeer.zip) và giải nén.
2. Mở Terminal, gõ `bash` và một dấu cách, kéo file `install.command` vào cửa sổ Terminal, bấm Enter.
3. Thoát hẳn Premiere rồi mở lại.
</details>

Bộ cài làm những việc sau trên máy bạn:

- Chép Crossianeer vào `~/Library/Application Support/Crossianeer`, và font còn thiếu vào `~/Library/Fonts`.
- Cài panel và một extension phụ vào Premiere.
- Bật `PlayerDebugMode` của Adobe, vì extension này là đồ nội bộ, chưa có chữ ký Adobe. Chế độ này áp dụng cho mọi extension CEP trên tài khoản của bạn.

## Dùng nhanh

1. Mở sequence có voice, vào tab **Tạo caption**, dán script (mỗi dòng là một caption).
2. Kiểm tra **Track voice** và **Ngôn ngữ**.
3. Chọn Style ở tab **Kiểu chữ**, rồi bấm **Tạo caption**.

Muốn đặt lẻ một dòng chữ thì chọn Style và bấm **Add to Timeline**: clip nằm ở playhead, trên track trống, không đè lên gì.

## Nên biết

- Giọng nói được xử lý ngay trên máy, không gửi đi đâu. Riêng nút **AI ngắt câu** gửi script cho Claude, và chỉ chạy khi máy có Claude Code.
- Burst, Round Sticker và Stamp chỉ hợp với cụm 1–5 từ.
- Kéo dài hay cắt ngắn một clip có animation theo từng từ thì chỉnh cả ô **Clip Length** trong Essential Graphics.
- Đây là bản riêng, chưa gộp vào Claude AI. Hai panel cài cùng lúc được.

## Báo lỗi, góp ý

Nhắn trong Slack, hoặc mở [Issue](https://github.com/snow1202/crossianeer/issues). Gửi kèm ảnh chụp panel và số phiên bản ở góc dưới bên phải.

Thành phần đi kèm và giấy phép: [licenses/THIRD-PARTY.md](licenses/THIRD-PARTY.md).
