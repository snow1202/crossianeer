// server/pick-color.jxa.js — mở kính hút màu của macOS (NSColorSampler), in "#rrggbb" (sRGB) hoặc dòng trống nếu người dùng bấm Esc.
// Chạy: /usr/bin/osascript -l JavaScript pick-color.jxa.js. Không cần cài gì thêm và không cần quyền quay màn hình.
ObjC.import('AppKit');
function run() {
  var app = $.NSApplication.sharedApplication, done = false, hex = '';
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory);   // không hiện icon ở Dock
  var sampler = $.NSColorSampler.alloc.init;
  sampler.showSamplerWithSelectionHandler(function (c) {
    try {
      if (c && !c.isNil()) {
        var s = c.colorUsingColorSpace($.NSColorSpace.sRGBColorSpace);
        hex = '#' + [s.redComponent, s.greenComponent, s.blueComponent].map(function (v) { return ('0' + Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16)).slice(-2); }).join('');
      }
    } finally { done = true; }
  });
  var end = Date.now() + 60000;
  while (!done && Date.now() < end) $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.03));
  return hex;
}
