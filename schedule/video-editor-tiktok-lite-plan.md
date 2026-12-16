# Plan Video Editor TikTok-lite — Text + Music + 2 Volume

| Trường | Giá trị |
|---|---|
| Trạng thái | Active — chờ implement P0→P2 |
| Ngày | 2026-12-16 |
| Phạm vi | `src/features/video-composer` editor hub: bỏ Trim/Sticker/Voice UI, giữ Text + Music + Original/Music volume, preset màu/nền/outline, catalog bundled 10 bài |
| Không làm | Trim timeline, sticker/emoji mới, voice-over mới, text theo đoạn (duration), music offset/cắt đoạn, font mới, backend contract |
| Liên quan | `schedule/video-composer-plan.md` (plan duy nhất backend-first), `src/features/video-composer/screens/editor-screen.tsx`, `docs/spec/video-composer.md` §4.5/§4.6/§4.7/§6/§8/§10 |
| Nền tảng | Expo SDK 57, RN 0.86, React 19.2.3, New Architecture, dev build, test chính trên Android device thật |
| Nguyên tắc | Route mỏng, feature dày, 1 chiều phụ thuộc (`app → features → entities → shared`). Mỗi mục `P*.x` = 1 PR độc lập |

## 0. Bối cảnh test device thật (đã chốt với user)

1. **Trim lag trên Android:** `editor-screen` build `composition` mới mỗi 100ms + `TrimPanel` tạo player thứ 2 (`useVideoPlayer`) + `generateThumbnailsAsync(10)` + `seekTo` liên tục → 2 decoder cùng file, giật.
2. **Sticker/icon sai box:** `buildStickerResource` ép vuông `size×size`, nhưng `drawOverlays` gọi `canvas.drawImage(image,x,y)` vẽ theo intrinsic PNG → lệch tâm. `stickerBounds()` vuông vs ảnh chữ nhật → `video-selection-box` (RN View) lệch icon.
3. **Nhạc nghe được nhưng không biết bài gì:** `audio-sheet` copy đúng vào draft (`importMusicTrack → paths.music`) và `composition` mix đúng nên có tiếng, nhưng ngoài editor chỉ có dot `selected` trên `ToolButton`, không có NowPlaying bar.
4. **Chữ thêm được, xóa khó, style cơ bản:** thêm qua `Modal pageSheet` full form, xóa nằm trong `utilityRow` chỉ hiện khi `canUndo||canRedo||selected`, cộng `estimateTextBounds` heuristic (`longest*fontSize*0.58`) lệch paragraph Skia thật nên tap chọn khó. `fontSize` ẩn (chỉ pinch), không có outline.

Quyết định đã chốt với user ngày 2026-12-16:

* Giữ `Text + Music + 2 volume (original + music)`.
* Bỏ UI `Trim + Sticker/Emoji + Voice`. Giữ model để draft cũ vẫn đọc/export được.
* Text cần luôn preset `màu/nền/outline`.
* Nhạc dùng catalog bundled 10 bài hiện tại (`MUSIC_CATALOG dev-01..dev-10`).

## 1. Thắc mắc còn lại + default nếu không ý kiến khác

| # | Câu hỏi | Default đề xuất |
|---|---|---|
| Q1 | Text hiện suốt video hay theo đoạn như TikTok? | v1 hiện suốt video. Không thêm `startMs/endMs` cho text. Phase 2 riêng nếu cần vì phải sửa `drawOverlays` theo `compositionTime` + UI timeline |
| Q2 | Preset text mấy kiểu? Có cần Bold/Italic? | 4 preset map xuống field cũ, không thêm font mới (giữ `sans/serif/mono` đã hỗ trợ `locale:vi`). Không Bold/Italic v1 |
| Q3 | Xoá text bằng gì? | Kéo xuống đáy → thùng rác đỏ (primary) + giữ nút Xoá fallback cho a11y |
| Q4 | Nhạc có cần chọn đoạn (offset) hay loop từ đầu? | v1 loop từ đầu (`MUSIC_MAX_LOOPS=8` giữ nguyên). Không offset/fade v1 |
| Q5 | Volume default? | Giữ `audio-config.ts`: `original=1.0, music=0.8`, warn khi tổng `>1.5`, không auto-normalize |
| Q6 | Trim bỏ hẳn hay giữ model? | Bỏ UI, giữ `draft.trim` trong schema, auto `0..source.duration`. Export không đổi |

## 2. Data model đích (giữ `schemaVersion: 1`)

Thêm optional để draft cũ vẫn parse được, không bump version:

```ts
// types.ts VideoTextOverlay +=
outline: boolean;        // default false
outlineColor: string;    // default "#000000"
```

`draft-schema.ts`:

* `textOverlaySchema` thêm `outline: z.boolean().default(false)`, `outlineColor: z.string().min(1).default("#000000")`.
* `trimSchema`, `stickerOverlaySchema`, `drawingSchema`, `musicSchema`, `voiceSchema` giữ nguyên để backward-compat. `voice` luôn `null` với draft mới.
* `createVideoDraft`: `trim = { startMs: 0, endMs: source.durationMs }`, `audio = { originalVolume: 1, music: null, voice: null }`.
* `validateVideoDraft`: draft cũ có `stickers/drawing/voice/trim lẻ` vẫn pass, chỉ UI không cho tạo mới.

Preset map (UI → model):

* `Classic`: `color=white, outline=true, outlineColor=black, background=false`
* `Outline`: `color=white, outline=true, background=false`
* `Pill`: `background=true, backgroundColor=black60/white, outline=false`
* `Transparent`: `background=false, outline=false`
* `outlineWidth = fontSize * 0.12` tính trong `overlay-assets`, không lưu draft.

## 3. UX mục tiêu kiểu TikTok (v1)

```text
[full-bleed preview 9:16, 1 Skia player duy nhất]
  right rail: [Aa] [♪] [Volume]  (bỏ film/sticker/mic)
  bottom: NowPlayingBar "♪ Morning Light • 00:20 [Đổi] [X]" khi có music
  text: tap Aa → input inline nổi trên stage (không pageSheet),
        tap preset đổi kiểu, kéo = di chuyển, pinch = scale,
        xoay 2 ngón = rotation, double-tap = edit, kéo đáy = thùng rác đỏ
  music: bottom sheet list 10 bài + check persistent + tap preview ngay,
         Done đóng sheet nhưng NowPlayingBar vẫn hiện tên bài
  volume: bottom sheet 2 slider native lớn + % + mute nhanh + warn clipping
```

Không dùng `Modal presentation pageSheet` cho text nữa. Keyboard dùng `react-native-keyboard-controller` đã có.

## 4. File map (mỗi P = 1 PR)

```text
P0 — Dọn UI (hết lag, không đổi model)
  SỬA screens/editor-screen.tsx
    # xoá activePanel trim, playheadMs/playerRef/seek, stickerVisible/recordingVoice
    # toolbar chỉ còn text/audio/volume, composition trim=full, audio={original,music}
  SỬA components/overlay-canvas.tsx
    # giữ text gesture, bỏ sticker branch nếu selected là sticker cũ chỉ render
  XOÁ UI trim-panel.tsx, timeline.tsx, sticker-sheet.tsx, use-audio-recorder UI block
    # giữ lib/trim.ts, lib/music-catalog.ts, types sticker/voice để parse draft cũ
    # xoá import trong editor-screen, để re-export deprecated nếu cần
  SỬA lib/composition.ts
    # preview buildComposition với trim full, SILENT_AUDIO khi recording (bỏ recording)
  TEST components/__tests__/trim-panel.test, timeline.test, sticker-sheet.test → xoá hoặc skip + ghi lý do
  Gate: Android device thật không còn player thứ 2, kéo preview 60fps, export cũ vẫn pass

P1 — Text TikTok + preset màu/nền/outline + fix box
  SỬA types.ts, lib/draft-schema.ts
    # thêm outline/outlineColor optional + default, zod default
  SỬA lib/overlay-assets.ts buildTextResource
    # vẽ outline bằng Skia stroke paint thứ 2 (cùng paragraph, không alloc per-frame)
    # outlineWidth từ fontSize, màu từ outlineColor
  SỬA lib/overlay-renderer.ts
    # bỏ estimateTextBounds heuristic cho selection, dùng resources.text[id].width/height thật
    # drawOverlays: text pass vẽ background → outline → fill theo preset
  SỬA hooks/use-overlay-editor.ts
    # addText/updateText nhận outline fields, giữ undoDepth=50, maxTextLayers=20, maxTextLength=200
  SỬA components/text-editor-sheet.tsx → text-inline-editor.tsx
    # input inline + preset bar 4 kiểu + 6-8 màu + align + delete
  SỬA components/overlay-canvas.tsx
    # selection box từ resource thật, thêm drag-to-trash threshold + haptic
  SỬA lib/__tests__/overlay-renderer.test, use-overlay-editor.test
  Gate: box khớp chữ thật (so screenshot), double-tap edit, kéo-trash xoá được bằng 1 tay

P2 — Music TikTok + 2 volume + NowPlaying
  SỬA components/audio-sheet.tsx → tách music-picker-sheet.tsx + volume-sheet.tsx
    # bỏ voice block, giữ copy vào draft via importMusicTrack, preview draft copy
    # picker row: artwork placeholder + title/artist/duration + check + adding state
    # volume: 2 VolumeSlider (original/music) + mute + clipWarning>1.5
  SỬA screens/editor-screen.tsx
    # thêm NowPlayingBar, toolbar music badge hiện tên bài rút gọn
  SỬA hooks/use-export.ts (không đổi logic, chỉ đảm bảo includeAudio khi music.volume>0)
  SỬA lib/__tests__/music-catalog.test, audio-files.test (bỏ voice cases mới)
  Gate: chọn bài → đóng sheet vẫn thấy tên bài, preview==export (cùng file draft), export MP4 có đủ 2 track
```

Cấm: import chéo `features/*`, logic domain trong `src/app`, thêm native lib mới, đổi `schemaVersion`.

## 5. Chi tiết kỹ thuật cần nhớ khi code

* Chỉ 1 decoder preview: `useVideoComposition` trong `OverlayCanvas`. Không tạo `useVideoPlayer` thứ 2.
* `buildOverlayResources` rebuild theo `stageWidth/Height` — giữ `useMemo`, không rebuild khi drag (liveOverlays là SharedValue).
* Outline render: `Skia.Paint` stroke, `setStyle(Stroke)`, `strokeWidth=fontSize*0.12`, vẽ trước `paragraph.paint`, sau `background`. Preview và export dùng chung `createDrawFrame/createPreviewDrawFrame`.
* Selection: `centerX/y` từ `overlay.x/y`, `halfW/H` từ `resource.width/height/2 + padding`, transform RN `[{rotate},{scale}]` khớp Skia `translate→rotate→scale`.
* i18n: thêm `videoText.preset_*`, `videoAudio.nowPlaying`, `videoEdit.deleteHint`; giữ `t()` fallback hiện tại.
* Analytics: giữ `videoOverlayAdded{kind:text}`, `videoMusicSelected{trackId}`.

## 6. Test + DoD

### Unit/Jest
* parse draft cũ có sticker/voice/trim lẻ vẫn pass, draft mới `voice=null`, `trim=full`.
* preset map → model đúng, `clampTextOpacity`, `clampVolume`.
* `hasAudibleAudio` với `original=0,music=null` → silent MP4 vẫn xuất được.

### Component
* text inline edit, preset switch không mất `x/y/scale`, trash xoá + undo khôi phục.
* music picker check persistent, remove music xoá file `paths.music`.
* volume slider 10% step, mute/unmute, warn khi tổng >1.5.

### Device (Android thật ưu tiên + 1 iOS)
* Pixel 4GB RAM: mở editor, preview không drop frame, không OOM (`resolveVideoMemoryBudget`, `previewMaxLongSide=960` khi <4GB).
* Export 1080×1920 H264 + cover, phát lại đủ tiếng gốc + nhạc.
* Kill/resume giữa export không mất draft.
* `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm test -- --ci` xanh.

### DoD
* [ ] Không còn Trim/Sticker/Voice UI, không còn player thứ 2.
* [ ] Text inline + 4 preset + outline export đúng, box khớp chữ.
* [ ] Nhạc bundled 10 bài, NowPlaying luôn thấy tên bài, 2 volume hoạt động.
* [ ] Draft cũ vẫn mở/export được.
* [ ] Device Android thật verified, không lag.

## 7. Rủi ro

* Outline stroke trên Skia paragraph tiếng Việt có dấu tổ hợp — cần screenshot `Morning Light` + text `Tiếng Việt có dấu` trước khi merge P1.
* `@expo/ui/community/slider` trên Android cũ nhạy — giữ `step=0.1`, `roundToStep` hiện tại.
* Xoá sticker assets khỏi bundle làm giảm size nhưng cần check `overlay-assets.generated.ts` import — làm ở PR riêng sau P2 nếu cần.
