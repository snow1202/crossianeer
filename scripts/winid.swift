// scripts/winid.swift — in id cửa sổ Premiere đang chứa panel Crossianeer (cho screencapture -l).
// Panel nổi: cửa sổ không tên; panel dock: cửa sổ chính (tên là đường dẫn project). In dòng "id x y w h tên".
import CoreGraphics
let l = CGWindowListCopyWindowInfo([.optionAll], kCGNullWindowID) as! [[String: Any]]
for w in l {
  let o = w[kCGWindowOwnerName as String] as? String ?? ""
  guard o.contains("Premiere"), (w[kCGWindowLayer as String] as? Int ?? 99) < 10, (w[kCGWindowIsOnscreen as String] as? Bool) == true else { continue }
  let b = w[kCGWindowBounds as String] as! [String: Any]
  print(w[kCGWindowNumber as String]!, b["X"]!, b["Y"]!, b["Width"]!, b["Height"]!, w[kCGWindowName as String] as? String ?? "")
}
