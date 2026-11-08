# Video Composer Spec — Titan

> **Vertical video post · Skia preview · Native export**
>
> Spec này là nguồn sự thật cho feature video composer. Code là nguồn sự thật
> về hành vi; tài liệu này chốt phạm vi, quyết định kỹ thuật, contract với
> backend và tiêu chí nghiệm thu. Kế hoạch chia PR nằm ở file riêng
> (`schedule/video-composer-plan.md`, chưa tạo).

| Trường       | Giá trị                                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Trạng thái   | **Approved v1.1 — music chọn từ catalog bundled; API contract là đề xuất chờ backend xác nhận**                                      |
| Ngày         | 2026-11-08                                                                                                                           |
| Phạm vi      | Video post dọc kiểu TikTok: quay/chọn, trim, cover, overlay, audio, draft, export, publish, feed playback                            |
| Liên quan    | `docs/design-system.md`, `docs/feel-spec.md`, `AGENTS.md`, `src/features/composer/`, `src/entities/post/`, `modules/media-pipeline/` |
| Nền tảng     | Expo SDK 57, RN 0.86.3, React 19.2.3, New Architecture, dev build, iOS 16.4+, Android API 28+                                        |
| Không hỗ trợ | Web, Expo Go, simulator/emulator là môi trường nghiệm thu                                                                            |

> **Không đọc source backend.** Mọi endpoint dưới đây là đề xuất contract từ
> phía mobile. Khi backend chốt, cập nhật `openapi/openapi.json` bằng
> `pnpm contract:sync` rồi chạy `pnpm codegen`; không sửa tay file vendored.

---

## 0. Quyết định đã chốt

| #   | Quyết định       | Giá trị                                                                                         | Hệ quả                                                                                 |
| --- | ---------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| D1  | Loại nội dung    | **Video post dọc**, không phải Story 24h                                                        | Không có viewer story, không có expiry                                                 |
| D2  | Điểm vào         | Create tab mở **Create menu**: Video / Photo or text / Drafts                                   | Không còn push thẳng `/composer`                                                       |
| D3  | Số clip          | **Một clip** mỗi post                                                                           | Không multi-clip, không transition, không speed ramp                                   |
| D4  | Thời lượng       | **1–60 giây**; source tối đa 10 phút / 500 MB                                                   | User trim một cửa sổ tối đa 60 giây                                                    |
| D5  | Output           | **1080×1920, 30 fps, H.264, ~8 Mbps, AAC 128 kbps, MP4**, tối đa 100 MB                         | Luôn export MP4 cuối trước khi publish                                                 |
| D6  | Feed             | Video post hiển thị **9:16**, full-bleed, poster từ cover đã upload                             | Feed cũ 16:9 vẫn đọc được                                                              |
| D7  | Editor           | **Native RN controls + Skia canvas preview**                                                    | Không dựng toàn bộ UI bằng Skia                                                        |
| D8  | Overlay          | Text, sticker, vẽ tay; **static cho toàn clip**                                                 | Timed overlay, animation, keyframe để sau                                              |
| D9  | Toạ độ overlay   | **Normalized 0..1** theo khung output                                                           | Preview và export dùng cùng một draw function                                          |
| D10 | Text input       | Native bottom sheet/TextInput; Skia chỉ render                                                  | Tránh IME/caret/selection trên canvas                                                  |
| D11 | Audio            | Original + một music track (catalog bundled) + một voice-over; volume thủ công                  | Không ducking, không fade, không waveform                                              |
| D12 | Cover            | Chọn thời điểm; generate từ **MP4 đã export**; JPEG 1080×1920                                   | Cover khớp 100% với frame đã publish                                                   |
| D13 | Draft            | Local, namespaced theo user; SQLite JSON + file trong document directory                        | Không cloud draft, không sync                                                          |
| D14 | Offline          | **Export offline có; publish offline không**                                                    | Publish cần mạng, lỗi thì giữ draft + file và Retry                                    |
| D15 | Outbox           | **Không dùng outbox cho video**                                                                 | Tránh video 100 MB chặn outbox chat/photo                                              |
| D16 | Backend          | Chỉ nhận **MP4 cuối + cover + caption + metadata**                                              | Không upload overlay/draft/audio track riêng                                           |
| D17 | Dependencies     | Pin đúng bộ beta.4: Skia 3.7.4, WebGPU 0.19.0, Reanimated 4.5.3, Worklets 0.11.3, engine beta.4 | Không dùng README main chưa publish                                                    |
| D18 | Engine lifecycle | Import **lazy** sau capability check                                                            | Dev client cũ không crash khi mở app                                                   |
| D19 | Platform         | iOS 16.4+, Android API 28+, Vulkan 1.1; dev build                                               | Không Expo Go, không web                                                               |
| D20 | Composer cũ      | Photo/text giữ nguyên; entry video chuyển sang editor mới                                       | Không có hai pipeline video song song                                                  |
| D21 | Trim precision   | 100 ms; frame output 30 fps                                                                     | UI và metadata dùng ms                                                                 |
| D22 | Fit              | `cover` mặc định; có toggle `contain`                                                           | Hỗ trợ video ngang, có letterbox đen                                                   |
| D23 | Export queue     | Tối đa 1 active + 3 waiting do engine quản lý                                                   | UI chỉ cho một export tại một thời điểm                                                |
| D24 | Publish retry    | Cùng `Idempotency-Key` khi retry không sửa; key mới nếu user sửa rồi đăng lại                   | Response mất không tạo post trùng                                                      |
| D25 | Feature flag     | `isVideoEngineAvailable()` + fallback screen                                                    | Có thể ẩn Video/Drafts khi binary chưa rebuild                                         |
| D26 | Music source     | **Catalog bundled trong app, 10 track dev-only**                                                | Không dùng document picker; track copy vào draft; đổi nguồn sau không đổi draft schema |

### 0.1 Ràng buộc dependency chính xác

| Package                          | Version           | Ghi chú                                                |
| -------------------------------- | ----------------- | ------------------------------------------------------ |
| `react-native-skia-webgpu-video` | `0.1.0-beta.4`    | Bản publish mới nhất tại thời điểm spec                |
| `react-native-skia`              | `3.7.4`           | Peer exact; package name **không** có scope `@shopify` |
| `react-native-webgpu`            | `0.19.0`          | Peer exact; kéo `react-native-webgpu-dawn@157.0.0`     |
| `react-native-reanimated`        | `4.5.3`           | Peer exact; repo hiện 4.5.1                            |
| `react-native-worklets`          | `0.11.3`          | Peer exact; repo hiện 0.10.1                           |
| `react-native-webgpu-dawn`       | `157.0.0`         | Cả Skia và WebGPU phải resolve cùng version            |
| `expo-camera`                    | `~57.0.6`         | Thêm mới                                               |
| `expo-build-properties`          | `~57.0.23`        | Thêm mới                                               |
| `expo-file-system`               | SDK 57 compatible | Thêm direct dependency                                 |
| `expo-asset`                     | SDK 57 compatible | Resolve bundled music asset trước khi copy vào draft   |
| `expo-keep-awake`                | SDK 57 compatible | Giữ màn hình sáng khi export/upload                    |

README main branch của engine ghi Skia `3.9.1` / WebGPU `0.21.0`; các version
này **chưa publish** và không dùng cho V1. Chỉ cân nhắc upgrade bằng PR riêng
khi có release chính thức, kèm chạy lại toàn bộ test matrix.

### 0.2 Giả định cần backend xác nhận

1. Server/proxy chấp nhận multipart video tối đa **100 MB** và timeout upload
   tối thiểu **10 phút**.
2. Video URL trả về hỗ trợ **HTTP Range** và đúng `Content-Type` để
   `expo-video` stream được.
3. `POST /posts` hỗ trợ header `Idempotency-Key` (lưu tối thiểu 24 giờ).
4. Server không transcode video trong V1; lưu nguyên MP4 đã upload.
5. Server dọn orphan upload sau 24 giờ.
6. Nếu backend không đáp ứng một mục, feature vẫn code được nhưng release bị
   chặn cho đến khi có phương án.

---

## 1. Mục tiêu và non-goals

### 1.1 Mục tiêu

1. User quay hoặc chọn một video dọc, trim, thêm overlay/audio, export và
   publish trong một flow liền mạch.
2. Preview và file export trông **giống nhau** ở mức pixel với overlay, fit,
   trim và cover.
3. Draft không mất khi app bị kill, hết pin hoặc hết mạng.
4. Video trong feed phát 9:16, có poster, không nháy đen, không tự phát tiếng.
5. Feature không làm hỏng composer photo/text, outbox, feed cũ hoặc web shell.
6. Mọi native dependency được pin, patch và kiểm tra trong CI.

### 1.2 Non-goals

- Story 24h, story viewer, story expiry.
- Multi-clip, transition, speed, reverse, freeze frame.
- Filter, LUT, beauty, background removal, green screen.
- Timed text/sticker, animation, keyframe.
- Auto caption, speech-to-text, lyric, remote sound catalog, search.
- Cloud draft, cross-device draft, draft sync.
- Background upload, resumable upload, publish khi offline.
- Web support, Expo Go support, tablet-specific layout.
- Server-side editing/transcoding.
- Layer reordering, grouping, blend mode.
- Remote music catalog, search, waveform, beat detection, ducking.
- Cover gallery/upload ảnh ngoài frame video.

---

## 2. Thuật ngữ

| Thuật ngữ   | Nghĩa                                                      |
| ----------- | ---------------------------------------------------------- |
| Source      | File video gốc user quay/chọn, đã copy vào draft directory |
| Trim        | Cửa sổ source được dùng, `[trimStartMs, trimEndMs)`        |
| Composition | Timeline engine dựng từ source + audio + thời lượng trim   |
| Overlay     | Text/sticker/drawing vẽ đè lên frame                       |
| Stage       | Vùng canvas preview trong editor                           |
| Export      | Render composition ra MP4 1080×1920                        |
| Cover       | JPG 1080×1920 generate từ MP4 export                       |
| Draft       | JSON + file local đủ để mở lại editor                      |
| Publish     | Upload video + cover rồi tạo post                          |
| Engine      | `react-native-skia-webgpu-video` + Skia + WebGPU           |

---

## 3. Hành trình người dùng

### 3.1 Entry

```
Create tab
  -> Create menu (form sheet)
       -> Video        -> /video-composer
       -> Photo or text-> /composer (existing)
       -> Drafts       -> /video-drafts
```

- `Photo or text` giữ nguyên composer hiện tại.
- Composer cũ không còn entry chọn/quay video; nếu user bấm video trong flow
  cũ, route sang `/video-composer`. Legacy draft có video vẫn publish được đến
  khi composer cũ được dọn.
- Nếu engine không khả dụng: hàng Video disabled kèm giải thích "Cần cập nhật
  ứng dụng"; Drafts disabled; Photo or text vẫn hoạt động.

### 3.2 Flow chính

```
Capture
  -> (record or library)
  -> Trim + Cover
  -> Edit (text/sticker/draw/audio/fit)
  -> Publish (caption, cover, export, upload)
  -> Feed
```

- Back từ Edit -> Trim; từ Trim -> Capture.
- Back từ Publish -> Edit; nếu đang export/upload thì hỏi hủy.
- Close ở Capture khi đã có source: hỏi "Lưu nháp?" / "Xóa".
- Auto-save draft sau khi source được copy; mọi bước sau đó đều có thể resume.

### 3.3 State machine

```
idle
  -> source_ready
  -> trimming
  -> editing
  -> exporting
  -> export_ready
  -> uploading
  -> publishing
  -> posted

exporting --cancel--> editing
exporting --fail----> editing (error banner)
uploading --fail----> export_ready (retry)
publishing --fail---> export_ready (retry)
export_ready --edit--> editing (mark stale)
```

`export_ready` bị coi là `stale` nếu `draft.updatedAt > export.createdAt`.

---

## 4. Navigation và màn hình

### 4.1 Routes

| Route             | File                                  | Presentation                                                     |
| ----------------- | ------------------------------------- | ---------------------------------------------------------------- |
| `/create-menu`    | `src/app/(modals)/create-menu.tsx`    | Modal form sheet, native header "Create"                         |
| `/video-composer` | `src/app/(modals)/video-composer.tsx` | Full-screen modal, `headerShown: false`, `gestureEnabled: false` |
| `/video-drafts`   | `src/app/(shared)/video-drafts.tsx`   | Native stack, header "Drafts"                                    |

Route params:

```ts
type VideoComposerParams = {
  draftId?: string;
  mode?: "capture" | "library";
};
```

- `draftId` -> load draft, bỏ qua Capture.
- `mode=library` -> mở picker ngay; hủy thì về Capture.
- Không truyền source URI qua params; source nằm trong draft.

Engine availability:

```ts
isVideoEngineAvailable():
  Platform.OS !== "web" &&
  TurboModuleRegistry.get("ReactNativeSkiaVideo") != null &&
  MediaPipeline supports generateThumbnail
```

- `VideoComposerScreen` chỉ import module an toàn; `VideoComposerRuntime` được
  `React.lazy(() => import("./video-composer-runtime"))` sau check.
- Import `react-native-skia-webgpu-video` ném lỗi ngay ở module scope nếu
  native module không có; tuyệt đối không import ở shell/route.
- Lazy import bắt lỗi `install()`/`frameProtocolVersion` và hiện fallback
  "Rebuild the app" thay vì crash.
- `MediaPipeline` check bằng `requireOptionalNativeModule("MediaPipeline")` và
  method `generateThumbnail`; thiếu thì chặn publish (cover).

`hrefs` thêm:

```ts
createMenu: "/create-menu";
videoComposer: "/video-composer";
videoDrafts: "/video-drafts";
```

### 4.2 Create menu

- Form sheet, native header, không tự vẽ header.
- Ba row icon + title + subtitle:
  - Video: "Record or choose a vertical video"
  - Photo or text: "Share photos or a thought"
  - Drafts: "Continue a video draft"
- Row height tối thiểu 56 pt; icon 24; không dùng màu brand cho toàn row.
- Nếu engine unavailable: Video/Drafts disabled, subtitle "Update the app to
  use video"; vẫn có thể chọn Photo or text.
- Analytics: `video_composer_opened` chỉ track khi vào composer thật.

### 4.3 Capture

Layout dọc, nền đen:

```
[flash] [timer]              [flip]
             9:16 camera
[library]       [record]      [done]
```

- `CameraView` mode video, `facing` back/front, `videoQuality="1080p"`,
  `videoBitrate={8_000_000}`, `enableTorch` khi back camera.
- Record button 72 pt; progress ring quanh button; timer mm:ss.
- `maxDuration: 60`; JS timer cũng auto-stop tại 60 giây.
- Đang quay: khóa flip/flash; cho phép stop; không cho back.
- Sau khi stop: copy file vào draft, đọc metadata, chuyển Trim.
- Library button mở `expo-image-picker` với `mediaTypes: ["videos"]`,
  `videoMaxDuration: 600`, `quality: 1`.
- Nếu camera permission denied: giải thích + Open Settings + Choose from
  library; không block toàn screen.
- Nếu microphone denied: cho quay silent, hiện warning "Video will be silent".
- Nếu cả hai denied: chỉ còn library.
- Haptics: bắt đầu quay, stop, auto-stop.
- Test IDs: `video-capture-view`, `video-record-button`,
  `video-library-button`, `video-flash-button`, `video-flip-button`.

### 4.4 Trim + Cover

Layout:

```
[back]                         [next]
             9:16 preview
        [play/pause] [mute]
  [cover thumb] 00:12 / 00:37
  [==== start handle ================= end handle ====]
  [thumbnail strip]
```

- Preview loop đúng cửa sổ trim.
- Timeline hiển thị 10 thumbnail từ source; handle kéo được; playhead kéo được.
- Trim tối thiểu 1 giây, tối đa 60 giây; bước 100 ms.
- Nếu source > 60 giây, cửa sổ trim bị giới hạn 60 giây; kéo cả cửa sổ để
  chọn đoạn khác.
- Nút Cover mở sheet 10 frame trong cửa sổ trim; chọn frame lưu
  `cover.timeMs` tương đối với composition.
- Preview mute mặc định; toggle mute không ảnh hưởng draft.
- Next disabled khi duration < 1 giây hoặc metadata invalid.
- Haptics khi handle chạm mốc 1 giây/60 giây và khi snap.
- Test IDs: `video-trim-handle-start`, `video-trim-handle-end`,
  `video-cover-button`, `video-play-toggle`, `video-mute-toggle`.

### 4.5 Edit

Layout:

```
[back]        [undo] [redo]        [next]
                9:16 stage
              [play/pause]
[Text] [Sticker] [Draw] [Audio] [Fit]
```

- Stage full width trừ 24 pt, aspect 9:16, tối đa chiều cao còn lại.
- Stage dùng `useVideoComposition`; preview lặp; audio mix theo composition.
- Toolbar 5 tool, icon + label; selected state rõ; 44 pt touch target.
- Text:
  - Bấm Text -> thêm layer ở giữa -> mở Text editor sheet.
  - Drag để di chuyển; pinch để scale/rotate; double-tap để sửa.
  - Selection box + delete button; tap ngoài để bỏ chọn.
- Sticker:
  - Mở sticker sheet 3 pack × 8 sticker.
  - Chọn -> thêm ở giữa; drag/pinch/rotate như text.
- Draw:
  - Vào draw mode: canvas nhận touch, toolbar đổi thành color/width/undo/clear/done.
  - Nét vẽ nằm trên video, dưới text/sticker.
  - Không eraser; undo/clear.
- Audio: mở Audio sheet.
- Fit: toggle `cover` / `contain`; default `cover`; lưu vào draft.
- Undo/redo: 50 bước, gồm overlay, trim, fit, audio; không gồm caption.
- Không layer reorder V1; z-order theo thứ tự tạo, drawing cố định.
- Test IDs: `video-stage`, `video-tool-text`, `video-tool-sticker`,
  `video-tool-draw`, `video-tool-audio`, `video-tool-fit`,
  `video-undo`, `video-redo`.

### 4.6 Text editor sheet

- Native modal/form sheet, header "Text" + Done.
- `TextInput` autoFocus, multiline, max 200 ký tự, hiển thị đếm.
- Style controls:
  - 3 font: Sans / Serif / Mono (bundle, có glyph tiếng Việt).
  - 6 màu chữ; 3 align; background pill on/off; opacity 0.3–1.
- Không cho font size slider; scale bằng gesture. Base size lưu normalized.
- Keyboard avoidance dùng `react-native-keyboard-controller`.
- Done -> commit layer + đóng sheet; Cancel -> revert nếu là layer mới.
- Không render caret/selection trong Skia.
- Test IDs: `video-text-input`, `video-text-done`.

### 4.7 Audio sheet

- Original volume slider 0–1, default 1.
- Music:
  - Mở catalog 10 track bundled; không dùng document picker.
  - Mỗi row: artwork màu, title, artist (fake), duration, preview play/pause.
  - Chọn track -> copy asset vào draft; hiển thị title + duration; có
    Change/Remove.
  - Volume 0–1, default 0.5 nếu có voice-over, ngược lại 0.8.
  - Loop bằng cách lặp audio item đến hết composition; tối đa 8 vòng.
  - Catalog chi tiết ở §8.2.
- Voice-over:
  - Record bằng `expo-audio`; tối đa bằng duration video.
  - Preview video muted trong lúc record.
  - Có Re-record/Delete; volume 0–1, default 1.
  - Chỉ một voice-over.
- Không fade/ducking/waveform V1.
- Nếu music/voice không dùng được do engine audio fail: ẩn sau feature flag
  `VIDEO_MULTITRACK_AUDIO` (mặc định bật sau khi pass gate).
- Test IDs: `video-audio-original-volume`, `video-music-list`,
  `video-music-track-<id>`, `video-music-preview`, `video-music-remove`,
  `video-voice-record`.

### 4.8 Publish

Layout:

```
[back]                         [Post]
             9:16 cover
  Caption (280)
  Cover         [change]
  Duration      00:37
  Size          ~42 MB
  Audio         Original + Music
  [export status / progress]
```

- Caption max 280, cùng giới hạn `Post.body`; optional.
- Cover preview 9:16; Change mở lại cover sheet.
- Summary duration, estimated/actual export size, audio tracks.
- Export status:
  - `not_exported`: Post bấm -> export -> upload.
  - `exporting`: progress + Cancel; Post disabled.
  - `ready`: Post bấm -> upload.
  - `stale`: Post bấm -> export lại.
  - `failed`: error + Retry.
- NetInfo offline: Post disabled, "Connect to publish"; draft vẫn mở được.
- Trong export/upload: giữ màn hình sáng bằng `expo-keep-awake`.
- App background/lock khi export/upload: abort, giữ draft, hiện "Continue when
  you return"; không giả vờ chạy nền.
- Sau success: xóa draft + file, `addCreatedPost`, đóng modal, toast "Posted".
- Lỗi: giữ nguyên screen, hiện message + Retry; draft đã auto-save.
- Test IDs: `video-publish-caption`, `video-publish-button`,
  `video-export-progress`, `video-cover-change`.

### 4.9 Drafts

- Native header "Drafts"; back.
- Row: cover 48×64, duration, updated relative time, caption preview 1 dòng,
  status (`Draft`, `Ready`, `Export needed`).
- Tap -> `/video-composer?draftId=...`.
- Delete: confirm; xóa row + files + export + index.
- Empty state: "No video drafts"; button "Create video".
- Max 20 draft; khi đủ, chặn tạo mới và yêu cầu xóa bớt; không tự xóa draft.
- Nếu source missing/corrupt: row disabled, badge "Media missing"; cho delete.
- Test IDs: `video-drafts-screen`, `video-draft-row-<id>`.

### 4.10 Feed video

- `PostVideo` nhận `aspectRatio` và `posterUrl`; `SharedVideoView` nhận
  `aspectRatio` (default 16/9 cho post cũ).
- New video post: `aspectRatio = video.width / video.height` (output 9/16),
  poster = `video.thumbnailUrl`.
- Autoplay muted khi viewable, pause khi ra khỏi viewport; giữ hành vi hiện tại.
- Không auto-unmute; user chủ động unmute.
- Detail/media viewer dùng cùng metadata; nếu thiếu metadata fallback 16/9.
- Không thay đổi shape `PostMedia`; `media` vẫn chứa video URL.

---

## 5. Tương tác và gesture

| Hành động      | Gesture         | Feedback                                          |
| -------------- | --------------- | ------------------------------------------------- |
| Chọn layer     | Tap             | Haptic selection, selection box                   |
| Di chuyển      | 1 finger drag   | Layer theo tay, canvas redraw mỗi frame           |
| Scale          | Pinch           | Continuous, clamp 0.2–4                           |
| Rotate         | 2-finger rotate | Continuous, hiển thị góc                          |
| Sửa text       | Double tap      | Native sheet                                      |
| Xóa layer      | Delete button   | Haptic warning, undo snackbar? Không; undo button |
| Trim handle    | Drag            | Haptic tại mốc 1s/60s, preview seek               |
| Timeline scrub | Tap/drag        | Preview seek, không autoplay                      |
| Record         | Tap             | Haptic medium, timer, ring                        |
| Stop record    | Tap             | Haptic success, chuyển Trim                       |
| Export xong    | Async           | Haptic success, banner                            |
| Publish xong   | Async           | Haptic success, toast                             |

- Mọi animation tự viết tôn trọng `useReducedMotion`; video preview không tự
  chạy khi reduce motion? V1: preview vẫn chạy sau thao tác chủ động, không
  autoplay khi mở editor nếu reduce motion.
- Không dùng `Alert` cho lỗi thường; inline banner/sheet.
- Không chặn UI bằng modal loading toàn màn; progress trong Publish.

---

## 6. Overlay model và Skia boundary

### 6.1 Nguyên tắc

1. Preview và export dùng **cùng một pure draw function**.
2. Overlay không chứa Skia object; chỉ JSON normalized.
3. Không capture `SkFont`, `SkImage`, `Paragraph` từ RN runtime sang export
   runtime. Mỗi runtime tự decode resource từ bytes.
4. Không dispose frame/image do engine trả về.
5. Geometry lưu normalized; font size và stroke width lưu theo tỉ lệ cạnh ngắn.

### 6.2 Draft overlay shape

```ts
type OverlayBase = {
  id: string;
  x: number; // 0..1, tâm layer
  y: number; // 0..1
  scale: number; // 0.2..4
  rotation: number; // degrees
  opacity: number; // 0..1
  z: number; // thứ tự vẽ
};

type TextOverlay = OverlayBase & {
  kind: "text";
  text: string; // <= 200
  font: "sans" | "serif" | "mono";
  fontSize: number; // fraction của min(width,height), vd 0.06
  color: string; // hex user content
  align: "left" | "center" | "right";
  background: boolean;
  backgroundColor: string;
};

type StickerOverlay = OverlayBase & {
  kind: "sticker";
  stickerId: string; // id trong registry
  size: number; // fraction của min(width,height)
};

type Drawing = {
  kind: "drawing";
  z: number;
  color: string;
  width: number; // fraction của min(width,height)
  strokes: Array<{
    points: Array<{ x: number; y: number }>; // normalized
  }>;
};
```

- Drawing luôn dưới text/sticker; không reorder.
- Text/sticker z theo thứ tự tạo; layer mới nhất nằm trên.
- `x/y` là tâm layer, không phải top-left, để scale/rotate quanh tâm.
- Khi đổi output size, normalized giữ nguyên hình; font size scale theo
  `min(width,height)`.

### 6.3 Giới hạn

| Mục             | Giới hạn        |
| --------------- | --------------- |
| Text layers     | 20              |
| Sticker layers  | 20              |
| Drawing strokes | 100             |
| Points/stroke   | 2.000           |
| Tổng points     | 50.000          |
| Text length     | 200 ký tự/layer |
| Draft JSON      | 4 MB            |
| Undo depth      | 50              |

Vượt giới hạn: chặn thao tác + message rõ; không tự xóa layer cũ.

### 6.4 Render pipeline

```
drawFrame({ canvas, currentTime, frames, width, height })
  1. fill black background
  2. draw video frame with fit cover|contain
  3. draw strokes
  4. draw stickers by z
  5. draw text by z
```

- Video item id cố định `"main"`; lấy `frames["main"]`.
- `drawVideoFrame(canvas, frame, dst, { fit })`; `dst` = full canvas.
- Text:
  - Build `Paragraph` trong target runtime; cache theo key
    `text|font|size|color|align|maxWidth|background`.
  - Max width `0.9 * width`; align theo layer.
  - Background pill dùng `Paragraph` metrics + rounded rect.
- Sticker: decode PNG bytes -> `SkImage` trong target runtime; draw với
  `size * min(width,height)`.
- Drawing: build `SkPath` từ points; stroke cap/join round.
- Selection box/hit-test dùng metrics đã đo; hit-test inverse transform.
- Preview:
  - Overlay state mirror vào `SharedValue` để gesture 60 fps.
  - `drawWhenPaused: [overlayRevision]`; bump revision mỗi frame gesture.
  - Commit vào React state/draft khi gesture kết thúc.
- Export:
  - Snapshot plain JSON; tạo renderer một lần; không đọc SharedValue.
  - Cache resource trong closure của export runtime; không tạo mỗi frame.
- Resource:
  - Font typeface, sticker image, paragraph cache build lazy trong runtime.
  - `afterDrawFrame` chỉ dọn temporary (nếu có), không dọn cache session.
  - Khi unmount/export xong, release cache nếu API hỗ trợ; không dispose frame
    của engine.

### 6.5 Cross-runtime asset registry

- `assets/overlay/fonts/*.ttf`, `assets/overlay/stickers/*.png`.
- Script `scripts/generate-overlay-assets.mjs` sinh
  `overlay-assets.generated.ts` chứa base64 + metadata; commit output.
- Lý do: asset URI/`require()` không đảm bảo đọc được trong worklet runtime;
  base64 decode bằng `Skia.Data.fromBytes` hoạt động ở cả hai runtime.
- Font:
  - Sans: Be Vietnam Pro (OFL) hoặc Inter (OFL) — phải có glyph tiếng Việt.
  - Serif: Lora (OFL).
  - Mono: JetBrains Mono (OFL) — verify glyph tiếng Việt trước khi dùng.
  - Fallback emoji/system qua `Skia.FontMgr.System()`; test iOS/Android.
- Sticker:
  - 3 pack × 8 PNG 512×512, nền trong suốt, license CC0/OFL-valid.
  - Không remote sticker, không GIF động.
- Bundle size: đo sau khi thêm; dự kiến +2–4 MB JS. Nếu vượt ngân sách, chuyển
  sang native asset loader ở phase sau, không đổi draft schema.

---

## 7. Source, camera, trim, cover

### 7.1 Camera

| Mục          | Giá trị                                           |
| ------------ | ------------------------------------------------- |
| Library      | `expo-camera`                                     |
| Mode         | Video                                             |
| Quality      | 1080p                                             |
| Bitrate      | ~8 Mbps nếu prop được hỗ trợ; verify SDK 57       |
| Max duration | 60 giây                                           |
| Orientation  | Portrait lock                                     |
| Torch        | Back camera only                                  |
| Mirror       | Theo mặc định expo-camera; không flip output      |
| Audio        | Bật nếu mic permission granted; silent nếu denied |

- `recordAsync` trả URI; copy ngay vào draft directory trước khi rời screen.
- Không giữ file trong cache của camera.
- Nếu app background khi đang quay: stop + giữ clip đã quay; không crash.

### 7.2 Library picker

- `expo-image-picker` `mediaTypes: ["videos"]`.
- `videoMaxDuration: 600` (10 phút); `quality: 1`.
- `allowsEditing: false`; trim trong editor.
- Copy file được chọn vào draft directory; không giữ URI tạm.
- `content://` (Android) phải copy qua `expo-file-system` trước khi dùng.

### 7.3 Metadata validation

Mở rộng `modules/media-pipeline`:

```ts
type VideoMetadata = {
  width: number;
  height: number;
  durationMs: number;
  fileSize: number | null;
  rotationDegrees: 0 | 90 | 180 | 270;
  codec: string | null; // "h264" | "hevc" | ...
  bitDepth: 8 | 10 | null;
  isHdr: boolean | null;
  hasAudio: boolean;
};
```

Validation:

| Điều kiện                   | Hành vi                                               |
| --------------------------- | ----------------------------------------------------- |
| Duration < 1.000 ms         | Reject: "Video is too short"                          |
| Duration > 600.000 ms       | Reject: "Video is longer than 10 minutes"             |
| File > 500 MB               | Reject: "Video is too large"                          |
| Width/height < 480p         | Reject: "Video resolution is too low"                 |
| > 4K                        | Reject hoặc downscale? V1: reject nếu > 4096 cạnh dài |
| Codec không phải H.264/HEVC | Reject: "Unsupported video format"                    |
| 10-bit/HDR                  | Reject V1: "HDR video is not supported yet"           |
| Rotation metadata           | Chấp nhận; engine tự xử lý rotation                   |
| Audio track                 | Chấp nhận; `hasAudio` dùng cho UI/metadata            |

- Nếu detect HDR/bit depth không đáng tin trên một platform: fail closed
  (reject) thay vì export màu sai.
- Metadata đọc lại sau khi copy; dùng số liệu của file trong draft, không dùng
  metadata từ picker.
- Lỗi đọc metadata: fallback `video-info.ts`; nếu vẫn fail, chặn flow.

### 7.4 Trim mapping

```
trimStartMs, trimEndMs
durationMs = trimEndMs - trimStartMs
compositionStartTime = 0
startTime = trimStartMs / 1000
duration = durationMs / 1000
```

- Trim step 100 ms.
- `durationMs` lưu trong draft; output duration lấy từ composition, không tin
  metadata tuyệt đối.
- Nếu source rotation 90/270, width/height hiển thị đã upright; output vẫn
  1080×1920.

### 7.5 Thumbnails

- Timeline/cover strip: `expo-video` `generateThumbnailsAsync(times, options)`.
- 10 mốc đều trong cửa sổ trim; `maxWidth/maxHeight` ~180 px để nhẹ.
- Kết quả là `VideoThumbnail` native ref; render bằng `expo-image`, không lưu
  file, không upload.
- Stale request: bỏ qua kết quả nếu source/trim đã đổi.
- Lỗi thumbnail: hiển thị placeholder; không chặn trim.

### 7.6 Cover

- UI chọn thời điểm trong cửa sổ trim; lưu `cover.timeMs` tương đối
  composition.
- Cover cuối cùng generate từ **MP4 export** bằng native MediaPipeline:
  - 1080×1920, JPEG quality 85, target ≤ 500 KB.
  - iOS: `AVAssetImageGenerator`, `appliesPreferredTrackTransform = true`,
    tolerance ±1 frame.
  - Android: `MediaMetadataRetriever`, frame gần nhất, xử lý rotation.
- Tại sao từ export: overlay, trim, fit, màu đã đúng; không lệch preview.
- Nếu cover generation fail: retry 1 lần; vẫn fail thì chặn publish với lỗi
  `COVER_FAILED`.
- Cover phải upload trước `POST /posts`.

### 7.7 Fit

- `cover`: fill 9:16, crop phần thừa; default.
- `contain`: fit toàn bộ frame, letterbox đen.
- Không manual pan/zoom V1.
- Fit áp dụng cho video; overlay vẫn theo khung output.
- Cover cũng dùng fit đã chọn.

---

## 8. Audio

### 8.1 Track model

| Track      | Số lượng | Volume                              | Ghi chú                                            |
| ---------- | -------- | ----------------------------------- | -------------------------------------------------- |
| Original   | 0/1      | 0–1, default 1                      | Từ video source; `audio: false` nếu volume 0       |
| Music      | 0/1      | 0–1, default 0.8 / 0.5 nếu có voice | Catalog bundled copy vào draft; loop tối đa 8 vòng |
| Voice-over | 0/1      | 0–1, default 1                      | Record bằng expo-audio; bắt đầu tại 0              |

- Tổng volume có thể clip; UI warning nếu original + music + voice > 1.5.
- Không normalize, không compressor, không ducking V1.
- Music bắt đầu tại 0; không offset V1.
- Voice-over bắt đầu tại 0; không offset V1.
- Nếu source không có audio, ẩn original volume.

### 8.2 Music catalog (bundled, dev-only)

- Nguồn nhạc là catalog cố định trong app, không phải file local của user.
- 10 track tại `assets/music/*.m4a`; mỗi track 15–30 giây để giữ bundle nhỏ
  (mục tiêu +4–6 MB).
- `src/features/video-composer/lib/music-catalog.ts`:

  ```ts
  type MusicTrack = {
    id: string; // vd "dev-01"
    title: string;
    artist: string; // fake, hiển thị trong list
    durationMs: number;
    module: number; // require("../../../../assets/music/dev-01.m4a")
    color: string; // artwork placeholder
  };

  export const MUSIC_CATALOG: readonly MusicTrack[];
  ```

- Chọn track:
  1. `Asset.fromModule(track.module).downloadAsync()`.
  2. Copy file đã resolve vào draft directory thành `music.m4a` bằng
     `expo-file-system`.
  3. Lưu `{ trackId, name, path, durationMs, volume }` vào draft.
- Preview và export đều dùng file copy trong draft, không đọc asset bundle
  trực tiếp; nhờ vậy preview khớp export và draft cũ không hỏng khi catalog đổi.
- Catalog thay đổi sau này: draft cũ vẫn dùng file local; nếu file mất thì bỏ
  track + warning như §9.4.
- Không search, không category, không download remote, không waveform.
- Bản quyền: track trong catalog là asset dev-only; trước production phải thay
  bằng nhạc có license rõ ràng hoặc chuyển sang catalog remote. Không ship nhạc
  vi phạm bản quyền.

### 8.3 Recording voice-over

- `expo-audio` recording preset high quality; output `.m4a`.
- Permission: `AudioModule.requestRecordingPermissionsAsync()`.
- Trước record: pause preview hoặc play muted; hiển thị countdown 3-2-1.
- Record tối đa `composition.duration`; auto-stop.
- Stop -> copy file vào draft; preview mix.
- Re-record xóa file cũ sau khi file mới thành công.
- Audio session:
  - Vào editor: `setAudioModeAsync({ playsInSilentMode: true,
allowsRecording: true })`.
  - Rời editor: restore mode mặc định.
  - Không bật background audio mode.
- Test tai nghe, loa ngoài, Bluetooth; test interruption (cuộc gọi).

### 8.4 Export audio

- Composition items:
  - Video item `audio: originalVolume > 0 ? { volume } : false`.
  - Music items lặp; mỗi item `kind: "audio"`, `volume`.
  - Voice item `kind: "audio"`, `volume`.
- `audioBitRate: 128_000`, `audioSampleRate: 44_100`, `audioChannelCount: 2`.
- Nếu không có audio item nào: export video silent; không set audio options.
- Output phải có audio track nếu có ít nhất một track volume > 0.

### 8.5 Audio acceptance gate

Thư viện beta.4 **chưa qualify audible output và A/V sync**. Gate bắt buộc trên
thiết bị thật:

1. Quay clip có tiếng nói + vỗ tay; export; phát lại trên loa và tai nghe.
2. Đo drift tại 0s, 30s, 60s; ngưỡng **< 100 ms**.
3. Test original only, music only, voice only, cả ba.
4. Test volume 0, 0.5, 1; không méo/rè bất thường.

Kết quả:

- Pass -> bật multi-track.
- Chỉ original pass -> tắt music/voice sau flag `VIDEO_MULTITRACK_AUDIO`;
  vẫn ship original audio.
- Original cũng fail -> **no-go** cho video feature; không ship silent trừ khi
  product quyết định lại.

---

## 9. Draft, file lifecycle và recovery

### 9.1 Đường dẫn

```
<documentDirectory>/video-drafts/<userKey>/<draftId>/
  source.<ext>
  music.m4a
  voice.m4a
  cover.jpg
  draft.json
<documentDirectory>/video-exports/<userKey>/<draftId>.mp4
<documentDirectory>/video-exports/<userKey>/<draftId>.tmp.mp4
<documentDirectory>/video-exports/<userKey>/<draftId>.cover.tmp.jpg
```

- `userKey = sanitize(userId) + "." + shortHash(userId)`; chỉ dùng
  `[A-Za-z0-9_-]`.
- `draftId` là UUID.
- SQLite key:
  - `videoDraft.<userKey>.<draftId>` -> draft JSON.
  - `videoDrafts.<userKey>` -> index JSON.
- Không dùng dấu `:` trong key: `drafts.ts` chỉ chấp nhận
  `[A-Za-z0-9._-]`.
- Không lưu source/export trong SQLite; chỉ lưu relative path/URI.

### 9.2 Draft JSON

- `schemaVersion: 1`.
- `id`, `userId`, `createdAt`, `updatedAt`, `clientPostId`.
- `source`: path, mime, width, height, durationMs, fileSize, rotation,
  codec, bitDepth, isHdr, hasAudio.
- `trim`: startMs, endMs.
- `cover`: timeMs.
- `fit`: `cover` | `contain`.
- `overlays`: text[], stickers[], drawing.
- `audio`: originalVolume,
  music { trackId, name, path, durationMs, volume } | null,
  voice { path, durationMs, volume } | null.
- `caption`: string.
- `export`: { status, path, width, height, durationMs, fileSize,
  createdAt, errorCode } | null.
- `lastStep`: `trim` | `edit` | `publish`.
- Không lưu text/caption vào analytics/log.

Example ở Phụ lục A.

### 9.3 Auto-save

- Sau khi source copy xong: tạo draft + index ngay.
- Debounce 400 ms cho thay đổi nhỏ; flush ngay khi:
  - chuyển step,
  - AppState -> background/inactive,
  - bắt đầu export,
  - bắt đầu upload,
  - đóng editor.
- Write atomic: ghi `draft.json.tmp` -> rename.
- Save lỗi: banner "Couldn't save draft"; giữ state trong RAM; retry.
- Không silently catch như composer cũ.

### 9.4 Resume

- Mở draft:
  - Validate schema; version tương lai -> "Update app", không xóa.
  - Source missing -> "Media missing"; cho xóa draft.
  - Export path missing -> status `not_exported`.
  - Export `updatedAt` cũ hơn draft -> `stale`.
  - Voice/music missing -> bỏ track + warning.
- Resume vào `lastStep`; nếu `publish` thiếu export thì về `edit`.
- Không tự động export lại khi resume.

### 9.5 Index và giới hạn

- Index JSON array summary: id, updatedAt, durationMs, coverPath,
  captionPreview, exportStatus.
- Max 20 draft/user; khi đủ, chặn tạo mới, yêu cầu xóa.
- Sort updatedAt desc.
- Tạo draft mới khi đã có 20: hiện sheet chọn draft để xóa; không tự xóa.
- Delete draft: xóa index -> JSON -> files -> export; idempotent.

### 9.6 Cleanup

- Mỗi app start (tối đa 1 lần/ngày):
  - Xóa `.tmp.mp4`, `.tmp.jpg` còn sót.
  - Xóa file trong `video-drafts` không có trong index và cũ hơn 24 giờ.
  - Xóa export không được draft nào tham chiếu và cũ hơn 7 ngày.
  - Không xóa draft/source của user.
- Export cũ có thể tái tạo; nếu tổng export > 2 GB, xóa export cũ nhất
  (trừ draft đang mở) sau khi confirm? V1: tự xóa export > 7 ngày.
- Storage check trước copy/export: yêu cầu trống >= 2× estimated size + 200 MB.
  Nếu không đủ: chặn với `STORAGE_LOW`.

### 9.7 User/account

- Draft namespaced theo user; không hiện draft của user khác.
- Logout không xóa draft; login lại vẫn thấy.
- Thiết bị dùng chung: draft là dữ liệu local; thêm "Delete all my drafts"
  trong Drafts (confirm). Không tự xóa khi logout.
- Không backup draft lên cloud. Nếu có thể, exclude thư mục draft khỏi
  iCloud/Android backup để tránh backup video lớn; verify ở implementation.

---

## 10. Export

### 10.1 Composition

```ts
const composition: VideoComposition = {
  duration: trimDurationMs / 1000,
  framePixelFormat: "yuv",
  lazyDecoders: true,
  items: [
    {
      id: "main",
      kind: "video",
      path: sourcePath,
      compositionStartTime: 0,
      startTime: trimStartMs / 1000,
      duration: trimDurationMs / 1000,
      maxLongSide: 1920,
      audio: originalVolume > 0 ? { volume: originalVolume } : false,
    },
    ...musicItems,
    ...(voice ? [voiceItem] : []),
  ],
};
```

- `musicItems`: lặp file nhạc đã copy trong draft đến hết
  `composition.duration`; mỗi item `startTime: 0`,
  `duration: min(musicDuration, remaining)`, tối đa 8 item.
- `voiceItem`: `compositionStartTime: 0`, `startTime: 0`,
  `duration: min(voiceDuration, composition.duration)`.
- `lazyDecoders: true` vì chỉ một video item; không cần giữ decoder lâu.
- `framePixelFormat: "yuv"` cho 8-bit SDR; giảm memory. Nếu source HDR/10-bit
  bị reject từ trước.

### 10.2 Output options

```ts
await exportVideoComposition({
  videoComposition: composition,
  outPath: tmpPath,
  width: 1080,
  height: 1920,
  frameRate: 30,
  bitRate: 8_000_000,
  codec: "h264",
  audioBitRate: 128_000,
  audioSampleRate: 44_100,
  audioChannelCount: 2,
  drawFrame,
  beforeDrawFrame,
  afterDrawFrame,
  abortSignal,
  onProgress,
  onProfile,
});
```

- `outPath` là `.tmp.mp4`; success -> rename thành `.mp4`.
- Không dùng HEVC V1 (tương thích server/feed); có thể thêm sau.
- Không upscale source: nếu source < 1080×1920, output vẫn 1080×1920 với
  letterbox/crop theo fit; chấp nhận mềm hơn.
- `onProgress` map `framesCompleted / nbFrames` -> 0..1.
- `onProfile` chỉ log debug; không gửi analytics chi tiết.

### 10.3 Draw function

- `drawFrame` pure, nhận `frames["main"]`.
- Fill black; draw video; draw overlays.
- Preview dùng cùng function, khác width/height và overlay source.
- Không đọc React state trong worklet; preview đọc SharedValue, export đọc
  snapshot.
- Không tạo `SkImage`/`Paragraph` mỗi frame.
- Không capture function không worklet-safe.

### 10.4 Queue, cancel, progress

- UI chỉ cho một export; nếu engine báo queue full, map thành
  `EXPORT_BUSY`.
- AbortController cho Cancel; error name `AbortError` -> `EXPORT_CANCELLED`.
- Hủy:
  - Dừng export, xóa tmp files, giữ draft, quay về Edit.
  - Không hiện lỗi đỏ; hiện toast "Export cancelled".
- Không cho back/close khi export mà không confirm.
- App background -> abort; giữ draft; hiện "Export stopped. Continue when you
  return."
- Progress:
  - 0–90% export,
  - 90–95% cover,
  - 95–100% finalize.
- Không fake progress khi upload; upload indeterminate.

### 10.5 Export invariants

1. Output duration = trim duration ±1 frame.
2. Output 1080×1920, 30 fps, H.264, có audio nếu có track.
3. Overlay giống preview trong sai số 1 px sau scale.
4. Cover lấy đúng frame tại `cover.timeMs`.
5. Không đọc/ghi file ngoài draft/export directories.
6. Không để lại `.tmp` sau success/fail/cancel.
7. Memory tracked không vượt budget; nếu vượt, fail với `EXPORT_MEMORY`.
8. File output <= 100 MB; nếu vượt, fail với `EXPORT_TOO_LARGE`.

### 10.6 Native thumbnail API

Mở rộng `MediaPipeline`:

```ts
generateThumbnail(options: {
  inputPath: string;
  timeMs: number;
  outputPath: string;
  maxWidth: number;
  maxHeight: number;
  quality: number; // 0..1
}): Promise<{ width: number; height: number; fileSize: number }>;
```

- iOS: `AVAssetImageGenerator`; `appliesPreferredTrackTransform`; JPEG.
- Android: `MediaMetadataRetriever`; handle rotation; JPEG.
- Chạy off JS thread.
- Rebuild dev client sau khi thêm native method.

---

## 11. Publish và API contract

### 11.1 Nguyên tắc

- Server chỉ nhận **MP4 cuối + cover + caption + metadata**.
- Không upload overlay JSON, draft, audio track riêng, filter metadata.
- Publish online-only V1; không outbox video.
- Retry thủ công dùng cùng `Idempotency-Key`.
- Thứ tự upload: **cover trước, video sau, post cuối**. Cover nhỏ nên fail
  sớm; nếu video fail, cover upload là orphan (TTL 24h).
- Không tạo post nếu thiếu video/cover.

### 11.2 Upload video

```
POST /uploads?kind=video
Content-Type: multipart/form-data

file=<mp4>
durationMs=37000
width=1080
height=1920
mimeType=video/mp4
hasAudio=true
```

Response đề xuất:

```json
{
  "mediaId": "med_video_123",
  "url": "https://cdn.example/video/123.mp4",
  "kind": "video",
  "durationMs": 37000,
  "width": 1080,
  "height": 1920,
  "mimeType": "video/mp4",
  "hasAudio": true,
  "sizeBytes": 42000000
}
```

- Client dùng `uploadVideoMedia`, không dùng `uploadMedia` cho video, để:
  - timeout 10 phút,
  - append metadata,
  - parse response video,
  - không auto-retry (tránh upload lại 100 MB).
- Upload ảnh cover dùng endpoint hiện có `POST /uploads?kind=image`.
- Server validate:
  - `durationMs` 1.000–60.000,
  - width/height dương, tỉ lệ hợp lệ,
  - MIME `video/mp4`,
  - size <= 100 MB,
  - owner của media khi tạo post.
- Server trả URL hỗ trợ Range.

### 11.3 Create post

```
POST /posts
Idempotency-Key: <draft.clientPostId>
Content-Type: application/json

{
  "body": "Caption",
  "mediaIds": ["med_video_123"],
  "video": {
    "durationMs": 37000,
    "width": 1080,
    "height": 1920,
    "coverMediaId": "med_cover_456",
    "hasAudio": true
  }
}
```

Response đề xuất:

```json
{
  "id": "post_789",
  "authorId": "user_1",
  "body": "Caption",
  "media": [{ "kind": "video", "url": "https://cdn.example/video/123.mp4" }],
  "video": {
    "durationMs": 37000,
    "width": 1080,
    "height": 1920,
    "thumbnailUrl": "https://cdn.example/cover/456.jpg",
    "hasAudio": true
  },
  "likeCount": 0,
  "likedByMe": false,
  "createdAt": "2026-11-08T10:00:00.000Z"
}
```

- `coverMediaId` không cần trả lại; `thumbnailUrl` là đủ cho client.
- `media` vẫn chứa video URL để tương thích feed cũ.
- `video` optional; post cũ không có.
- `body` optional/empty được; video là content bắt buộc.

### 11.4 Idempotency

- `clientPostId` tạo khi draft tạo mới; lưu draft.
- Mỗi lần Post gửi cùng `Idempotency-Key`.
- Server lưu key + response tối thiểu 24 giờ.
- Nếu response mất, Retry không đổi nội dung dùng cùng key -> trả post gốc;
  client không tạo trùng.
- Nếu user quay lại Edit sau khi publish fail rồi Post lại, tạo
  `clientPostId` mới và cảnh báo có thể duplicate nếu server đã tạo post cũ.
  V1 không có "check publish status".
- Nếu backend chưa hỗ trợ: vẫn gửi header (an toàn), nhưng release cần xác
  nhận; nếu không, phải chấp nhận rủi ro duplicate và ghi rõ.

### 11.5 Lỗi publish

| HTTP/Code       | UI message               | Hành vi                        |
| --------------- | ------------------------ | ------------------------------ |
| 401             | Session expired          | Refresh auth; nếu fail, login  |
| 403             | Not allowed              | Không retry; giữ draft         |
| 413             | Video is too large       | Không retry; yêu cầu trim/giảm |
| 415             | Unsupported video format | Không retry; quay/chọn lại     |
| 422             | Invalid video metadata   | Không retry; log code          |
| 429             | Too many attempts        | Retry sau delay; giữ draft     |
| 5xx             | Server error             | Retry được; giữ draft          |
| NETWORK/TIMEOUT | Connection lost          | Retry; giữ draft; không outbox |
| PARSE           | Invalid response         | Retry 1 lần; sau đó báo lỗi    |

- Không retry tự động hàng loạt. User bấm Retry.
- Upload video timeout: 10 phút; cover: 60 giây; post: 30 giây.
- `client` hiện có timeout 10 giây; truyền `timeoutMs` cho upload.
- Nếu cần Cancel upload: thêm `signal` vào `RequestOptions` (compose với
  timeout). Nếu không làm, disable back/close và hiện "Keep app open".

### 11.6 Server requirements

1. Multipart body >= 100 MB; proxy timeout >= 10 phút.
2. `Range` requests cho video; `Accept-Ranges: bytes`; `Content-Type: video/mp4`.
3. Lưu `hasAudio`, `durationMs`, `width`, `height` cùng media.
4. Cover là image; có `thumbnailUrl` stable.
5. Validate media thuộc user + kind trước khi tạo post.
6. Dọn orphan upload 24 giờ.
7. Không transcode V1; nếu transcode, vẫn phải giữ duration/metadata đúng.
8. `Idempotency-Key` cho `POST /posts`.
9. Không strip audio track khi lưu MP4.
10. CDN cache cover/video; video không cache HTML.

### 11.7 Contract workflow

- Không sửa tay `openapi/openapi.json`.
- Khi backend merge: `pnpm contract:sync` (đọc backend checkout) ->
  `pnpm contract:verify` -> `pnpm codegen`.
- Trước khi contract sẵn sàng:
  - Handwritten types/API trong `src/entities/post/` và
    `src/shared/media/upload.ts`.
  - Không import generated type cho video.
- Mock backend `src/shared/api/mock-handlers.ts` cập nhật:
  - nhận `kind=video`,
  - trả metadata,
  - lưu post có `video`,
  - trả `thumbnailUrl`.
- E2E dùng mock; device QA dùng backend thật.

---

## 12. Entity và feed changes

### 12.1 Model

```ts
export type PostVideo = {
  durationMs: number;
  width: number;
  height: number;
  thumbnailUrl: string;
  hasAudio: boolean;
};

export type Post = {
  // ...existing
  video?: PostVideo | null;
};
```

- Giữ `PostMedia` nguyên shape `{ kind, url }`.
- Không thêm overlay/draft vào entity.
- `video` optional để post cũ parse được.

### 12.2 Schema

- `postVideoSchema`:
  - durationMs int >= 0,
  - width/height int > 0,
  - thumbnailUrl URL,
  - hasAudio boolean.
- `postSchema.video`: `.nullish()`.
- `createVideoPostInputSchema` riêng:
  ```ts
  {
    body: string.trim().max(280),
    videoMediaId: string.min(1),
    coverMediaId: string.min(1),
    durationMs: int 1000..60000,
    width: int > 0,
    height: int > 0,
    hasAudio: boolean,
  }
  ```
- Không nới `createPostInputSchema` cũ; composer photo/text không đổi.
- `parseCreateVideoPostInput` log warn + null, không throw.

### 12.3 API

- `createVideoPostRemote(input, { idempotencyKey, fetchImpl })`:
  - body `{ body, mediaIds: [videoMediaId], video: {...} }`,
  - header `Idempotency-Key`,
  - parse `Post | null`.
- `uploadVideoMedia(asset, metadata, { timeoutMs, fetchImpl })` trong shared
  media/upload; trả `UploadedVideo`.
- Không cache trong API; `addCreatedPost` ghi canonical list.

### 12.4 Feed

- `PostCard`:
  - lấy first video media,
  - truyền `aspectRatio` từ `post.video` hoặc 16/9,
  - truyền `posterUrl = post.video?.thumbnailUrl ?? null`.
- `PostVideo` thêm props `aspectRatio`, `posterUrl`.
- `SharedVideoView` thêm prop `aspectRatio` default 16/9.
- Không đổi testID cũ.
- Detail/media viewer dùng cùng logic; nếu thiếu metadata, 16/9.
- `MediaGrid` vẫn xử lý ảnh; video single hiển thị qua `PostVideo`.

### 12.5 Compatibility

- Post cũ không có `video`: parse OK, render 16/9, không poster.
- Server cũ trả thiếu `video` cho post mới: feed vẫn render qua `media`, mất
  poster/9:16; release cần backend đã deploy.
- Client cũ gặp post video mới: `media` có video URL; vẫn render 16/9 như
  hiện tại; không crash.
- Không xóa `PostMedia.kind` video.

---

## 13. Dependencies, native config, build

### 13.1 Install

```bash
pnpm add --save-exact react-native-reanimated@4.5.3 react-native-worklets@0.11.3
pnpm add --save-exact react-native-skia@3.7.4 react-native-webgpu@0.19.0
pnpm add --save-exact react-native-skia-webgpu-video@0.1.0-beta.4
pnpm exec expo install expo-camera expo-build-properties expo-file-system \
  expo-asset expo-keep-awake
```

- Không cài `@shopify/react-native-skia`; engine peer dùng `react-native-skia`.
- Không dùng `react-native-skia-webgpu-video@latest` trong CI; pin exact.
- `react-native-webgpu-dawn` phải là `157.0.0` cho cả hai package.

`package.json` thêm:

```json
{
  "pnpm": {
    "overrides": {
      "react-native-webgpu-dawn": "157.0.0"
    }
  },
  "expo": {
    "install": {
      "exclude": ["react-native-reanimated", "react-native-worklets"]
    }
  }
}
```

- `expo.install.exclude` tránh `expo install --check` hạ version.
- `pnpm-workspace.yaml` chỉ thêm `allowBuilds` nếu dependency mới có build
  script cần chạy; kiểm tra `pnpm install` output trước.

### 13.2 Skia patch

Engine yêu cầu patch `react-native-skia@3.7.4` trước khi compile native:

- `RNDawnContext.h`: checked Graphite submissions.
- `JsiSkSurface.h`: `enableCheckedSubmissions` / snapshot ownership.
- `JsiSkApi.h`: `__rnskvTrimRecorderCache`.

Quy trình bắt buộc:

1. `pnpm patch react-native-skia@3.7.4`.
2. Port 3 hunk từ
   `node_modules/react-native-skia-webgpu-video/patches/react-native-skia+3.7.4.patch`
   sang patch package-relative (bỏ prefix `node_modules/react-native-skia/`).
3. `pnpm patch-commit <temp-dir>` -> `patches/react-native-skia@3.7.4.patch`.
4. `package.json`:
   ```json
   {
     "pnpm": {
       "patchedDependencies": {
         "react-native-skia@3.7.4": "patches/react-native-skia@3.7.4.patch"
       }
     }
   }
   ```
5. Thêm `scripts/verify-skia-patch.mjs`:
   - kiểm tra 3 file chứa symbol đã patch,
   - so SHA-256 với expected,
   - fail CI nếu lệch.
6. `postinstall`: `pnpm codegen && node scripts/verify-skia-patch.mjs`.

Không dùng `pnpm exec skia-video-patch-canvas` trong postinstall mặc định:
script ghi trực tiếp vào `node_modules`, có thể sửa hardlink pnpm store. Chỉ
dùng fallback khi `node-linker=hoisted` và đã xác nhận.

Upgrade Skia/engine phải tạo patch mới + chạy lại toàn bộ test matrix; không
tái sử dụng patch cũ.

### 13.3 app.config plugins

Thứ tự:

```ts
plugins: [
  "expo-router",
  // ...existing
  "react-native-webgpu",
  [
    "expo-build-properties",
    {
      android: { minSdkVersion: 28 },
      ios: { deploymentTarget: "16.4" },
    },
  ],
  [
    "expo-camera",
    {
      recordAudioAndroid: true,
      barcodeScannerEnabled: false,
    },
  ],
  "./plugins/with-titan-permissions",
  "./plugins/with-video-composer",
];
```

- `react-native-webgpu` trước `expo-build-properties` để build-properties
  override minSdk 26 -> 28.
- `expo-camera` trước `with-titan-permissions` để message permission của Titan
  thắng.
- `with-video-composer`:
  - iOS `CADisableMinimumFrameDurationOnPhone = true` (ProMotion).
  - Không thêm background audio mode.
  - Không hardcode permission message; dùng `with-titan-permissions`.
- `with-titan-permissions` đã có CAMERA, RECORD_AUDIO, READ_MEDIA_*; giữ
  nguyên.
- CNG: không commit/sửa tay `android/` hoặc `ios/`.

### 13.4 Build

```bash
pnpm install
pnpm exec expo prebuild --clean
pnpm android
pnpm eas:ios:dev
```

- Node phải có trong `PATH` khi `pod install` và Gradle build (Dawn).
- iOS device build qua EAS `development-device`; simulator không phải môi
  trường nghiệm thu.
- Android emulator cần Vulkan 1.1; dùng máy thật để QA.
- Mọi thay đổi native (thêm camera, WebGPU, MediaPipeline) cần rebuild dev
  client; JS thường ngày dùng `npx expo start`.
- `runtimeVersion: fingerprint` giữ EAS Update khớp binary; thay native
  dependency tạo fingerprint mới.
- Nếu Gradle OOM: tăng `org.gradle.jvmargs` qua `withGradleProperties` hoặc
  local `gradle.properties` (không commit `android/`).
- Đo binary size trước/sau; WebGPU/Dawn tăng đáng kể; ghi vào release note.

### 13.5 React Compiler

- Repo bật `experiments.reactCompiler`.
- Worklet/draw function phải được kiểm tra với React Compiler.
- Nếu compiler memoize sai closure của editor, thêm `"use no memo"` ở đầu file
  component tương ứng; không tắt compiler toàn app.
- Test export/preview trên build production (React Compiler bật) trước khi
  release.

---

## 14. Performance và memory

### 14.1 Budget

| Hạng thiết bị | `totalMemory` | Engine budget | Preview `maxLongSide` |
| ------------- | ------------- | ------------- | --------------------- |
| High          | >= 6 GB       | 256 MB        | 1280                  |
| Mid           | >= 4 GB       | 192 MB        | 1280                  |
| Low           | < 4 GB        | 128 MB        | 960                   |

- `configureVideoMemory({ maxBytes })` gọi một lần trước player/export đầu
  tiên; idempotent.
- Budget chỉ track video resources của engine, không phải toàn process.
- Preview decode `maxLongSide`; export decode `maxLongSide: 1920`.
- Export luôn 1080×1920, không upscale.
- Không giữ nhiều player/export session; unmount giải phóng.

### 14.2 Gate

1. Preview >= 30 fps trên Pixel 8a và iPhone 15 Pro; overlay drag >= 50 fps.
2. Export 60 giây 1080p <= 2× realtime trên Pixel 8a và iPhone 15 Pro.
3. Không OOM trên thiết bị 4 GB RAM với clip 60 giây.
4. Tracked memory không vượt budget; log `getVideoResourceStats()` ở debug.
5. App cold start không tăng > 200 ms do lazy import.
6. Export 4K source (downscale 1080) không crash; ghi nhận thời gian.
7. Binary size tăng được đo; nếu > 60 MB, xem xét asset/sticker strategy.

### 14.3 Tối ưu

- `lazyDecoders: true` cho single clip.
- `yuv` frames cho 8-bit SDR.
- 10 thumbnails 180 px, không full-res.
- Preload sticker/font một lần per runtime; paragraph cache.
- Không setState mỗi gesture frame; dùng SharedValue + commit on end.
- Không log mỗi frame.
- Ảnh cover JPEG quality 85; không PNG.
- Music loop tối đa 8 item, không hàng trăm.

---

## 15. Accessibility, i18n, motion

### 15.1 Accessibility

- Canvas Skia không accessible; bổ sung:
  - Stage label: "Video preview, 37 seconds, 3 overlays".
  - Layer list (trong Text/Sticker tool) liệt kê layer + delete; cho screen
    reader chọn layer.
  - Mỗi control có `accessibilityLabel`, `accessibilityRole`, state.
  - Trim handles: `accessibilityRole="adjustable"` + `onAccessibilityAction`
    tăng/giảm 100 ms.
  - Volume sliders: adjustable + giá trị %.
  - Record button: label + elapsed time.
  - Progress: `accessibilityValue` + announce khi xong/lỗi.
- Touch target >= 44×44.
- Dynamic Type: native labels scale; text trong canvas dùng normalized, không
  scale theo OS (user đã chỉnh bằng gesture).
- Contrast: chrome trắng trên đen; swatch có viền; không dùng màu làm tín hiệu
  duy nhất.
- Reduce motion: không autoplay preview khi mở; transition dùng opacity.
- Không yêu cầu gesture phức tạp cho chức năng chính: có nút play/pause, trim
  handles, delete.

### 15.2 i18n

- Thêm key vào `src/shared/i18n/locales/{en,vi,es}.json`.
- Không hardcode string trong feature.
- Số thời lượng format theo locale; dùng helper hiện có hoặc thêm.
- Tên "Video", "Drafts", "Cover", "Music", "Voice-over" giữ ngắn.

### 15.3 Motion/haptics

- Haptic:
  - record start/stop: medium,
  - trim snap/limit: light,
  - layer select: light,
  - delete: warning,
  - export success: success,
  - publish success: success,
  - error: error (chỉ lỗi chặn).
- Dùng `src/shared/lib/haptics.ts`, không gọi expo-haptics trực tiếp.
- Không rung mỗi frame gesture.
- Motion:
  - sheet native,
  - tool selection 120–160 ms opacity/scale nhẹ,
  - progress dùng layout animation nhẹ,
  - tôn trọng reduce motion.

---

## 16. Security, privacy, logging

- Draft/video local nằm trong app sandbox; không upload trước khi user bấm Post.
- Không log:
  - file path,
  - caption/nội dung text,
  - URL media có token,
  - userId đầy đủ.
- Sentry breadcrumb chỉ: stage, error code, duration bucket, platform,
  device tier.
- Token vẫn ở `expo-secure-store`; không đưa vào FormData/log.
- Upload dùng HTTPS; không tắt ATS/cleartext.
- Không yêu cầu quyền thừa: photo library chỉ khi picker cần; camera/mic chỉ
  khi vào Capture.
- Music: catalog bundled là asset dev-only; trước release thay bằng nhạc có
  license rõ ràng hoặc catalog remote. Không upload track nhạc riêng; chỉ ghép
  vào MP4.
- Draft là dữ liệu nhạy cảm: thêm "Delete all my drafts" trong Drafts.
- Không backup draft lên cloud nếu tránh được; nếu không, document directory
  vẫn được OS backup — ghi nhận risk.
- Không đưa video vào analytics; chỉ metadata tổng hợp.

---

## 17. Analytics

Thêm vào `src/shared/analytics/events.ts`:

| Event                      | Khi nào                   | Props                                            |
| -------------------------- | ------------------------- | ------------------------------------------------ |
| `video_composer_opened`    | Vào composer              | source (`capture`/`library`/`draft`)             |
| `video_source_selected`    | Có source hợp lệ          | sourceKind, durationBucket, resolutionBucket     |
| `video_trim_committed`     | Rời Trim                  | durationBucket                                   |
| `video_overlay_added`      | Thêm text/sticker/stroke  | kind                                             |
| `video_music_selected`     | Chọn track trong catalog  | trackId                                          |
| `video_export_started`     | Bắt đầu export            | durationBucket, overlayCount, hasMusic, hasVoice |
| `video_export_succeeded`   | Export xong               | durationBucket, elapsedBucket, outputSizeBucket  |
| `video_export_failed`      | Export lỗi                | errorCode, stage                                 |
| `video_export_cancelled`   | User hủy                  | durationBucket                                   |
| `video_publish_started`    | Bắt đầu upload            | durationBucket, source                           |
| `video_publish_succeeded`  | Post xong                 | durationBucket, uploadElapsedBucket              |
| `video_publish_failed`     | Publish lỗi               | errorCode, httpStatusBucket                      |
| `video_draft_saved`        | Lưu draft lần đầu/ resume | step                                             |
| `video_draft_resumed`      | Mở draft                  | step, ageBucket                                  |
| `video_engine_unavailable` | Fallback                  | reason                                           |

- Không gửi text/caption/path.
- Bucket duration: `<5s`, `5–15s`, `15–30s`, `30–60s`.
- Bucket size: `<10MB`, `10–30MB`, `30–60MB`, `>60MB`.
- Nếu chưa có vendor driver, `trackEvent` hiện tại vẫn hoạt động.

---

## 18. Test plan và acceptance

### 18.1 Unit

- `buildComposition(source, trim, audio, fit)`:
  - time mapping đúng,
  - music loop đúng, không vượt duration,
  - voice clamp.
- `music-catalog`:
  - id unique, duration > 0, track count = 10,
  - `Asset.fromModule` resolve và copy đúng vào draft,
  - draft thiếu file nhạc -> bỏ track + warning.
- `overlay-renderer` pure geometry:
  - normalized -> pixel,
  - hit-test với translate/scale/rotate,
  - clamp scale/rotation.
- Draft:
  - schema validate/migrate,
  - key sanitize/hash,
  - atomic save/load,
  - corrupt JSON,
  - missing source,
  - max 20.
- Publish:
  - upload form fields,
  - response parse,
  - idempotency header,
  - error mapping,
  - no auto-retry video.
- Feed:
  - parse post có/không `video`,
  - aspect ratio,
  - poster fallback.

### 18.2 Component

- Create menu: engine available/unavailable, web.
- Capture: permission states, timer, max 60, mic denied.
- Trim: min/max, snap, cover sheet, thumbnails stale.
- Edit: add/move/scale/rotate text/sticker; draw; undo/redo; fit toggle.
- Audio: catalog list, preview, select/change/remove, volume, record permission,
  re-record.
- Publish: offline, export states, retry, cancel.
- Drafts: empty, list, missing media, delete.
- Không snapshot canvas pixel; mock engine hook.

### 18.3 Integration / E2E

- Mock API `EXPO_PUBLIC_API_MOCK=true`:
  - Create menu -> Video -> pick fixture -> trim -> text -> export stub ->
    publish -> feed shows post.
- Upload fake:
  - 200 success,
  - 413 -> message,
  - 500 -> retry,
  - network drop -> keep draft.
- Draft kill/resume:
  - kill app sau source copy,
  - kill sau overlay,
  - kill sau export,
  - reopen.
- Permission denial matrix.
- Engine unavailable:
  - mock native module absent; app opens; Create menu fallback.
- Maestro selectors dùng testID ở Phụ lục B.

### 18.4 Device matrix

| Thiết bị                          | Mục đích                                     |
| --------------------------------- | -------------------------------------------- |
| iPhone 15 Pro (iOS 26/27)         | High tier, ProMotion, H.264/HEVC, HDR reject |
| iPhone 12/13 (iOS 16.4+)          | Mid tier, 4 GB RAM, iOS min                  |
| Pixel 8a (Android 17)             | High tier, Vulkan, 4K                        |
| Pixel 4a/6a (Android 11–14)       | Mid/low, API 28–30, ImageReader fallback     |
| Samsung mid-range (Android 12/13) | Vendor codec/rotation                        |
| Thiết bị 4 GB RAM                 | OOM gate                                     |

### 18.5 Manual acceptance

1. Quay 60 giây 1080p; preview mượt; stop đúng 60.
2. Chọn video 4K ngang; trim 37 giây; fit cover/contain; không crash.
3. Text tiếng Việt + emoji; sticker; vẽ; undo/redo 20 lần.
4. Original + music chọn từ catalog + voice; nghe rõ; drift < 100 ms tại 60 giây.
5. Export; file 1080×1920, 30 fps, H.264, audio đúng; mở bằng player ngoài.
6. Cover đúng frame; feed poster không nháy; video 9:16.
7. Kill app giữa các bước; resume đúng; không mất overlay.
8. Hủy export; không còn file tmp; draft còn.
9. Publish offline -> disabled; online -> post; retry không duplicate.
10. Dev client cũ (không có native module) -> app vẫn mở, fallback đúng.
11. VoiceOver/TalkBack đi hết flow chính.
12. Reduce motion + Dynamic Type không vỡ layout.

### 18.6 Definition of done

- Spec này được approve.
- Dependency/patch/native build xanh trên iOS + Android.
- Audio gate pass.
- Unit/component/E2E xanh.
- Device matrix pass.
- API contract backend xác nhận; mock cập nhật.
- Không regression composer/feed/outbox.
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm contract:verify` xanh.
- Rollout flag/kill switch đã có.

---

## 19. Rollout

| Phase | Nội dung                                                              | Gate                                  |
| ----- | --------------------------------------------------------------------- | ------------------------------------- |
| 0     | Dependency spike: build, patch, preview 1 clip, export silent, memory | iOS + Android build xanh; export chạy |
| 1     | Capture, library, metadata, trim, cover, export silent, feed publish  | Device matrix cơ bản                  |
| 2     | Text, sticker, draw, undo/redo, fit                                   | Overlay WYSIWYG pass                  |
| 3     | Audio original + music + voice                                        | Audio gate pass                       |
| 4     | Drafts, publish/API, idempotency, errors                              | API contract + E2E                    |
| 5     | Hardening, a11y, perf, rollout                                        | Full acceptance                       |

- Phase 0 là **go/no-go**: nếu export/preview không ổn định trên thiết bị thật,
  dừng trước khi làm UI.
- Feature flag:
  - `isVideoEngineAvailable()` (binary),
  - `VIDEO_MULTITRACK_AUDIO` (audio gate),
  - có thể thêm remote flag sau; V1 dùng local constant + EAS Update.
- Rollout nội bộ trước; không bật cho production đến khi audio/cover/publish
  pass.
- Kill switch: ẩn Video/Drafts trong Create menu nếu crash rate tăng; composer
  photo/text vẫn dùng được.

---

## 20. Risks và mitigations

| Risk                                          | Mức        | Mitigation                                                     |
| --------------------------------------------- | ---------- | -------------------------------------------------------------- |
| Beta engine lỗi production                    | Cao        | Phase 0 gate; pin version; feature flag; test matrix           |
| Audible output/A-V sync chưa qualify          | Cao        | Audio gate; fallback original-only; no-go nếu original fail    |
| 4K cases known issues                         | Trung bình | Downscale 1920; reject HDR/10-bit; test 4K                     |
| Memory/OOM trên máy 4 GB                      | Cao        | Budget tiers; maxLongSide; 1080 output; no 4K decode           |
| Skia patch/pnpm store                         | Cao        | pnpm patch; hash verify; no postinstall write; CI              |
| Native build phức tạp (Dawn/Node)             | Trung bình | Dev build; EAS; document; Phase 0                              |
| Expo SDK 57 vs Skia 3 lệch version chính thức | Trung bình | Dev build; expo-doctor; test; upgrade sau                      |
| React Compiler phá worklet                    | Trung bình | "use no memo" nếu cần; test production build                   |
| Font/sticker/music license                    | Trung bình | OFL/CC0 assets; music dev-only thay trước release; ghi license |
| Text tiếng Việt/emoji tofu                    | Trung bình | Font coverage test; system fallback                            |
| Upload 100 MB timeout/proxy                   | Cao        | Backend requirement; 8 Mbps; timeout 10m; retry manual         |
| Duplicate post khi response mất               | Trung bình | Idempotency-Key; backend confirm                               |
| Storage đầy do draft                          | Trung bình | Limits; cleanup; 2× free check; delete all                     |
| Draft backup iCloud/Android                   | Thấp       | Exclude nếu được; document                                     |
| Offline publish kỳ vọng                       | Trung bình | Spec rõ online-only; UI message; defer background              |
| Old dev client crash                          | Cao        | Lazy import; TurboModule check; fallback                       |
| Feed cũ 16:9                                  | Thấp       | Default aspect ratio; optional video metadata                  |
| API backend chưa sẵn sàng                     | Cao        | Contract proposal; mock; feature flag; không hand-edit OpenAPI |

---

## 21. Deferred register

Các mục sau **không làm V1**; không thêm code path nửa vời:

- Multi-clip, transition, speed, reverse, freeze.
- Timed overlay/keyframe/animation.
- Filter/LUT/beauty/background removal.
- Auto caption/speech-to-text/lyric.
- Remote music catalog/search, waveform, beat sync, ducking/fade.
- Story 24h.
- Cloud draft/sync.
- Background/resumable upload; offline publish; outbox video.
- Web support.
- HEVC output, 60 fps output, 4K output.
- Manual pan/zoom, crop rectangle, layer reorder/group/blend.
- Cover upload từ ảnh ngoài.
- Server-side editing/transcoding.

---

## Phụ lục A — Draft JSON example

```json
{
  "schemaVersion": 1,
  "id": "d8f2b1c4-3a7e-4f10-9b2a-6c1d2e3f4a5b",
  "userId": "user_1",
  "clientPostId": "d8f2b1c4-3a7e-4f10-9b2a-6c1d2e3f4a5b",
  "createdAt": "2026-11-08T09:50:00.000Z",
  "updatedAt": "2026-11-08T10:02:13.000Z",
  "lastStep": "edit",
  "source": {
    "path": "file:///.../video-drafts/user_1.abc123/d8f2.../source.mov",
    "mimeType": "video/quicktime",
    "width": 1080,
    "height": 1920,
    "durationMs": 37000,
    "fileSize": 48000000,
    "rotationDegrees": 0,
    "codec": "h264",
    "bitDepth": 8,
    "isHdr": false,
    "hasAudio": true
  },
  "trim": { "startMs": 1200, "endMs": 38200 },
  "cover": { "timeMs": 1500 },
  "fit": "cover",
  "overlays": {
    "text": [
      {
        "id": "txt_1",
        "kind": "text",
        "text": "Xin chào",
        "font": "sans",
        "fontSize": 0.06,
        "color": "#FFFFFF",
        "align": "center",
        "background": true,
        "backgroundColor": "#000000",
        "x": 0.5,
        "y": 0.2,
        "scale": 1,
        "rotation": 0,
        "opacity": 1,
        "z": 1
      }
    ],
    "stickers": [],
    "drawing": {
      "kind": "drawing",
      "z": 0,
      "color": "#FF3B30",
      "width": 0.006,
      "strokes": [
        {
          "points": [
            { "x": 0.3, "y": 0.6 },
            { "x": 0.32, "y": 0.62 }
          ]
        }
      ]
    }
  },
  "audio": {
    "originalVolume": 1,
    "music": {
      "trackId": "dev-01",
      "name": "Golden Hour (dev)",
      "path": "file:///.../music.m4a",
      "durationMs": 24000,
      "volume": 0.5
    },
    "voice": {
      "path": "file:///.../voice.m4a",
      "durationMs": 30000,
      "volume": 1
    }
  },
  "caption": "Caption",
  "export": {
    "status": "stale",
    "path": "file:///.../video-exports/user_1.abc123/d8f2....mp4",
    "width": 1080,
    "height": 1920,
    "durationMs": 37000,
    "fileSize": 42000000,
    "createdAt": "2026-11-08T10:00:00.000Z",
    "errorCode": null
  }
}
```

---

## Phụ lục B — Test IDs

| Screen         | Test IDs                                                                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Create menu    | `create-menu-screen`, `create-menu-video`, `create-menu-post`, `create-menu-drafts`                                                            |
| Composer shell | `video-composer-screen`, `video-unsupported`                                                                                                   |
| Capture        | `video-capture-view`, `video-record-button`, `video-library-button`, `video-flash-button`, `video-flip-button`                                 |
| Trim           | `video-trim-handle-start`, `video-trim-handle-end`, `video-cover-button`, `video-play-toggle`, `video-mute-toggle`                             |
| Edit           | `video-stage`, `video-tool-text`, `video-tool-sticker`, `video-tool-draw`, `video-tool-audio`, `video-tool-fit`, `video-undo`, `video-redo`    |
| Text           | `video-text-input`, `video-text-done`                                                                                                          |
| Sticker        | `video-sticker-sheet`, `video-sticker-<id>`                                                                                                    |
| Draw           | `video-draw-canvas`, `video-draw-color`, `video-draw-width`, `video-draw-clear`                                                                |
| Audio          | `video-audio-original-volume`, `video-music-list`, `video-music-track-<id>`, `video-music-preview`, `video-music-remove`, `video-voice-record` |
| Publish        | `video-publish-caption`, `video-publish-button`, `video-export-progress`, `video-cover-change`                                                 |
| Drafts         | `video-drafts-screen`, `video-draft-row-<id>`                                                                                                  |
| Feed           | `post-video-<id>` (giữ nguyên), `video-toggle-<id>`, `video-mute-<id>`                                                                         |

---

## Phụ lục C — File tree dự kiến

```
src/features/video-composer/
  index.ts
  types.ts
  screens/
    video-composer-screen.tsx        # shell + capability gate
    video-composer-runtime.tsx       # lazy-loaded engine UI
    video-drafts-screen.tsx
  components/
    capture-step.tsx
    trim-step.tsx
    edit-step.tsx
    publish-step.tsx
    overlay-canvas.tsx
    text-editor-sheet.tsx
    sticker-sheet.tsx
    audio-sheet.tsx
    timeline.tsx
  hooks/
    use-video-draft.ts
    use-video-engine.ts
    use-overlay-editor.ts
    use-export.ts
    use-publish-video.ts
  lib/
    composition.ts
    music-catalog.ts
    overlay-renderer.ts
    overlay-assets.ts
    overlay-assets.generated.ts
    limits.ts
    errors.ts
    paths.ts
  api/
    publish.ts

src/app/(modals)/create-menu.tsx
src/app/(modals)/video-composer.tsx
src/app/(shared)/video-drafts.tsx

src/features/composer/components/create-menu-sheet.tsx
src/entities/post/video.ts
src/entities/post/schema.ts
src/entities/post/api.ts
src/shared/media/upload.ts
src/shared/media/video-info.ts
src/shared/ui/video/video-view.tsx
src/shared/ui/icons/icon-map.ts
src/shared/analytics/events.ts
src/shared/i18n/locales/{en,vi,es}.json
src/shared/storage/db/drafts.ts
modules/media-pipeline/src/MediaPipeline.types.ts
modules/media-pipeline/ios/MediaPipelineModule.swift
modules/media-pipeline/android/src/main/java/.../MediaPipelineModule.kt
plugins/with-video-composer.js
scripts/generate-overlay-assets.mjs
scripts/verify-skia-patch.mjs
patches/react-native-skia@3.7.4.patch
assets/overlay/fonts/*
assets/overlay/stickers/*
assets/music/*
```

---

## Phụ lục D — References

- Expo SDK 57 Camera: https://docs.expo.dev/versions/v57.0.0/sdk/camera/
- Expo SDK 57 Video: https://docs.expo.dev/versions/v57.0.0/sdk/video/
- Expo SDK 57 Build Properties: https://docs.expo.dev/versions/v57.0.0/sdk/build-properties/
- Expo SDK 57 FileSystem: https://docs.expo.dev/versions/v57.0.0/sdk/filesystem/
- Expo SDK 57 Asset: https://docs.expo.dev/versions/v57.0.0/sdk/asset/
- Engine repo: https://github.com/batical/react-native-skia-webgpu-video
- Engine npm: https://www.npmjs.com/package/react-native-skia-webgpu-video
- React Native Skia: https://shopify.github.io/react-native-skia/
