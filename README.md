# Gia sư Rubik cho iPhone

Ứng dụng iOS của [Gia sư Rubik](https://rubik-tutor.github.io) (mã nguồn:
[rubik-tutor.github.io](https://github.com/rubik-tutor/rubik-tutor.github.io)): khối 3D
xoay được, bộ giải CFOP / hai pha / ngắn nhất kèm giải thích tiếng Việt, gợi ý, nhập khối thật,
thư viện OLL/PLL, skin, cảm giác nam châm và tiếng "xoạch". **Dùng được khi không có mạng.**

## Cách làm: một vỏ Swift quanh trang web

App là một **vỏ SwiftUI** chứa một `WKWebView` chạy chính trang web, đóng gói sẵn trong app.
Bộ giải vẫn là bản JavaScript (port từ Python) chạy trong một Web Worker, nên chỉ có **một bộ
giải** để bảo trì: sửa ở repo web, chạy `scripts/update-site.sh`, rồi build lại app.

Phần native là những gì một tab Safari không làm được:

| Tính năng | Ở đâu | Vì sao cần native |
|---|---|---|
| Rung Taptic Engine khi nam châm hút lớp | `Haptics.swift`, `NativeBridge.js` | Safari trên iOS không có `navigator.vibrate`, nên trên trình duyệt iPhone công tắc "📳 Rung" bị ẩn |
| Chạy offline, có origin thật | `SiteResolver.swift`, `BundleSchemeHandler.swift` | WebKit không nạp *module* Worker từ `file://` |
| Liên kết web mở trong Safari | `NavigationPolicy.swift` | App chỉ hiển thị trang của chính nó |
| Không zoom, không menu nhấn giữ | `NativeBridge.js` | Cho cảm giác của một app |
| Tiếng xoay hoà cùng nhạc, theo công tắc Im lặng | `RubikTutorApp.swift` (`AVAudioSession .ambient`) | Như các game khác |

### Vì sao dùng scheme riêng `rubik://app/`?

Trang web tạo bộ giải bằng `new Worker("static/engine/worker.js", { type: "module" })`. Nếu
nạp từ `file://`, trang có origin "mờ" (opaque), nên WebKit từ chối module script và module
worker. App vì vậy tự đóng vai một máy chủ web nhỏ: `BundleSchemeHandler` trả lời mọi yêu cầu
`rubik://app/...` bằng tệp tương ứng trong thư mục `Site` của app, kèm đúng `Content-Type`
(module script bắt buộc phải là `text/javascript`). Trang có một origin thật, nên module,
worker và `localStorage` (lưu skin và cảm giác xoay) đều chạy được.

`SiteResolver` là phần thuần (không dùng WebKit), có unit test cho các quy tắc an toàn: chỉ
phục vụ origin của app, và không bao giờ trả về tệp ngoài thư mục `Site` (`..`, `%2e%2e`).

### Từ `navigator.vibrate` sang Taptic Engine

Trang web gọi `navigator.vibrate(5 + 10 * lực)` khi nam châm hút lớp. `NativeBridge.js` được
chèn vào trang *trước mọi script khác*, và định nghĩa `navigator.vibrate` để gửi mẫu rung sang
Swift. Motor rung của Android nhận *thời lượng*, còn Taptic Engine phát những *cú gõ ngắn có độ
mạnh*. `HapticPattern` vì vậy đổi thời lượng thành độ mạnh: từ 15 ms trở lên là gõ mạnh nhất,
và mẫu `[bật, tắt, bật, …]` thành một chuỗi cú gõ.

## Cấu trúc

Mã chia làm hai tầng. **`RubikTutorCore`** là một Swift package chứa logic thuần, không dùng
UIKit hay WebKit: ánh xạ URL, mẫu rung, quy tắc điều hướng. Nó build và test được ở mọi nơi có
Swift, kể cả Linux. **App** (`RubikTutor/`) là tầng mỏng nói chuyện với WebKit và UIKit, và
dùng `RubikTutorCore` như một dependency.

```
Package.swift                Swift package RubikTutorCore
Sources/RubikTutorCore/
  SiteResolver.swift         URL rubik://app/... -> tệp trong Site
  HapticPattern.swift        mẫu rung -> cú gõ Taptic Engine
  NavigationPolicy.swift     ở lại trong app hay mở Safari
Tests/RubikTutorCoreTests/   unit test (XCTest), chạy cả trên Linux
project.yml                  XcodeGen: nguồn sự thật của dự án Xcode (.xcodeproj được sinh ra)
RubikTutor/
  RubikTutorApp.swift        @main: cửa sổ SwiftUI, phiên âm thanh
  TutorWebView.swift         WKWebView + cấu hình + điều hướng
  BundleSchemeHandler.swift  "máy chủ web" nội bộ dùng SiteResolver
  Haptics.swift              phát chuỗi cú gõ trên Taptic Engine
  NativeBridge.js            chèn vào trang: navigator.vibrate, tắt zoom
  Site/                      trang web đã build (scripts/update-site.sh), SOURCE.txt ghi commit
  Assets.xcassets            biểu tượng, màu nền Paper (sáng/tối như --paper của trang)
RubikTutorTests/             XCTest đầu-cuối trong WKWebView thật (cần simulator)
scripts/update-site.sh       lấy trang web mới nhất từ repo web
scripts/make-icon.py         vẽ biểu tượng app
```

## Build trên Mac

Cần Xcode 16 và [XcodeGen](https://github.com/yonaskolb/XcodeGen):

```bash
brew install xcodegen
xcodegen generate            # sinh RubikTutor.xcodeproj từ project.yml
open RubikTutor.xcodeproj
```

- **Simulator:** chọn một iPhone rồi bấm Run (⌘R).
- **iPhone thật:** vào target RubikTutor, mục Signing & Capabilities, chọn Team (một Apple ID
  miễn phí là đủ để cài lên máy của chính bạn), cắm máy rồi Run.
- **Không có Mac:** mỗi lần push, GitHub Actions build bản cho simulator. Tải artifact
  `RubikTutor-simulator` của lượt chạy, giải nén, rồi kéo `RubikTutor.app` vào một simulator
  đang chạy.

Gỡ lỗi trang: bản Debug bật `isInspectable`, nên có thể mở Safari, chọn Develop rồi chọn
Simulator (hoặc tên iPhone) để dùng Web Inspector như với một trang web.

## Cập nhật trang web trong app

```bash
scripts/update-site.sh               # clone repo web (nhánh main) rồi build
scripts/update-site.sh ../rubik      # hoặc dùng bản checkout có sẵn trên máy
```

Script dùng chính gói Python của repo web để build (`python -m rubik build-site`, chỉ cần
thư viện chuẩn), chép kết quả vào `RubikTutor/Site`, và ghi commit nguồn vào `SOURCE.txt`.

## Test

Logic thuần, chạy trên bất kỳ máy nào có Swift 5.9 trở lên (macOS hoặc Linux):

```bash
swift test
```

Trên Linux không có Xcode, chỉ cần [toolchain Swift cho Linux](https://www.swift.org/install/linux/):
giải nén rồi thêm `usr/bin` vào `PATH`. CI chạy `swift test` cả trên Linux lẫn macOS. Trên macOS
một số đoạn mã khác: chẳng hạn giá trị boolean từ JavaScript được nhận ra qua CoreFoundation,
thư viện vốn không có trên Linux.

Test đầu-cuối của app, cần Mac có Xcode và simulator:

```bash
xcodebuild test -project RubikTutor.xcodeproj -scheme RubikTutor \
  -destination 'platform=iOS Simulator,name=iPhone 16'
```

- **Unit** (`swift test`): `SiteResolverTests` (ánh xạ URL, chặn `..`, Content-Type),
  `HapticPatternTests`, `NavigationPolicyTests`.
- **Đầu-cuối** (`WebAppTests`): nạp trang đóng gói qua `rubik://app` trong một `WKWebView` cấu
  hình y như app, rồi kiểm tra khối 3D hiện ra mà không có lỗi script, bộ giải trả lời từ một
  module worker, `navigator.vibrate` tồn tại, `localStorage` lưu được, và URL có `?v=<hash>`
  vẫn tìm đúng tệp.

## Giới hạn

- Phông Be Vietnam Pro tải từ Google Fonts. Khi không có mạng, trang dùng phông hệ thống;
  mọi thứ khác vẫn chạy.
- Tiếng xoay bị tắt khi bật công tắc Im lặng (danh mục âm thanh `.ambient`, như game).
- Đưa lên TestFlight hoặc App Store cần tài khoản Apple Developer (trả phí) và Team ID trong
  `project.yml`.
