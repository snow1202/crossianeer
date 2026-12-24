// scripts/click.swift — bấm chuột THẬT (sự kiện hệ thống) để test panel như người dùng bấm, không phải el.click().
//   click x y [x y …]   bấm lần lượt từng điểm (toạ độ màn hình, đơn vị point), cách nhau 300 ms
//   dbl x y             bấm đúp
//   drag x y x2 y2      nhấn giữ rồi kéo
//   move x y            chỉ di chuột
//   scroll x y dy       lăn chuột (pixel; dy < 0 = cuộn xuống)
//   key esc             bấm phím Escape (đóng menu / hộp chọn file lỡ mở)
//   win                 in cửa sổ Premiere: pid id x y w h tên
//   locked              màn hình có đang khoá không
// Cần quyền Accessibility cho app chạy lệnh (Terminal / Claude). Xong thì trả chuột về chỗ cũ.
import Foundation
import CoreGraphics

let a = Array(CommandLine.arguments.dropFirst())
let old = CGEvent(source: nil)?.location ?? .zero
func post(_ t: CGEventType, _ p: CGPoint) {
  CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left)?.post(tap: .cghidEventTap)
}
switch a.first ?? "" {
case "click":
  var i = 1
  while i + 1 < a.count {
    let p = CGPoint(x: Double(a[i])!, y: Double(a[i + 1])!)
    post(.mouseMoved, p); usleep(120_000)
    post(.leftMouseDown, p); usleep(60_000)
    post(.leftMouseUp, p); usleep(300_000)
    i += 2
  }
  post(.mouseMoved, old)
case "dbl":
  let p = CGPoint(x: Double(a[1])!, y: Double(a[2])!)
  post(.mouseMoved, p); usleep(120_000)
  for n in 1...2 {
    for t in [CGEventType.leftMouseDown, .leftMouseUp] {
      let e = CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left)
      e?.setIntegerValueField(.mouseEventClickState, value: Int64(n)); e?.post(tap: .cghidEventTap); usleep(50_000)
    }
    usleep(60_000)
  }
  usleep(200_000); post(.mouseMoved, old)
case "drag":
  let p = CGPoint(x: Double(a[1])!, y: Double(a[2])!), q = CGPoint(x: Double(a[3])!, y: Double(a[4])!)
  post(.mouseMoved, p); usleep(120_000); post(.leftMouseDown, p); usleep(80_000)
  for k in 1...10 { let f = Double(k) / 10; post(.leftMouseDragged, CGPoint(x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f)); usleep(30_000) }
  post(.leftMouseUp, q); usleep(200_000); post(.mouseMoved, old)
case "move":
  post(.mouseMoved, CGPoint(x: Double(a[1])!, y: Double(a[2])!))
case "scroll":   // lăn chuột tại x y: dy < 0 = cuộn xuống
  let p = CGPoint(x: Double(a[1])!, y: Double(a[2])!), dy = Int32(a[3])!
  post(.mouseMoved, p); usleep(120_000)
  for _ in 0..<5 { CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: dy / 5, wheel2: 0, wheel3: 0)?.post(tap: .cghidEventTap); usleep(30_000) }
  usleep(300_000); post(.mouseMoved, old)
case "win":
  // In các cửa sổ Premiere đang hiện: "pid id x y w h tên" (panel nổi = cửa sổ không tên).
  // Panel nổi chỉ hiện khi Premiere đang ở trước (Premiere ẩn nó khi chuyển app) và có thể nằm ở tầng "floating".
  let l = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]] ?? []
  for w in l where (w[kCGWindowOwnerName as String] as? String ?? "").contains("Premiere") && (w[kCGWindowLayer as String] as? Int ?? 99) < 10 {
    let b = w[kCGWindowBounds as String] as? [String: Any] ?? [:]
    print(w[kCGWindowOwnerPID as String]!, w[kCGWindowNumber as String]!, b["X"]!, b["Y"]!, b["Width"]!, b["Height"]!, w[kCGWindowName as String] as? String ?? "")
  }
case "locked":
  let d = CGSessionCopyCurrentDictionary() as? [String: Any] ?? [:]
  print("locked:", (d["CGSSessionScreenIsLocked"] as? Int) ?? 0)
case "key":
  for down in [true, false] { CGEvent(keyboardEventSource: nil, virtualKey: 53, keyDown: down)?.post(tap: .cghidEventTap) }
default:
  FileHandle.standardError.write("Dùng: click x y [x y …] | move x y | key esc\n".data(using: .utf8)!)
  exit(1)
}
