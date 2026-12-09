# Plan Video Editor Hub — Gộp Trim + Edit kiểu TikTok (plan duy nhất cho UI refactor)

> **Nguồn sự thật:** `docs/spec/video-composer.md` (contract + quyết định D1–D29) + code đã landed trong `src/features/video-composer/`.
> **Plan này không đổi contract backend, không đổi draft schema v1 ngoài `lastStep`, không đổi export/publish pipeline.** Chỉ đổi anatomy + preview engine + gesture thread.
> Mỗi mục `E*.x` = 1 PR độc lập. Không gộp 2 mục vào một PR.
> Khi code khác plan, ghi vào §10 rồi sửa plan trước — không sửa spec trong PR feature.

| Trường | Giá trị |
|---|---|
| Trạng thái | Draft — chờ duyệt, chưa bắt đầu |
| Ngày | 2026-12-09 |
| Phạm vi | Gộp `Trim + Edit` thành 1 Editor-hub full-bleed kiểu TikTok; giữ `Capture` và `Publish` riêng |
| Không làm | Không gộp Capture vào Editor; không đổi backend/upload/cover contract; không đổi export output 1080×1920 |
| Liên quan | `docs/spec/video-composer.md §4.3-4.8`, `docs/design-system.md`, `docs/feel-spec.md`, `schedule/video-composer-plan.md`, `schedule/feel-plan.md`, `AGENTS.md` |
| Nền tảng | Expo SDK 57, RN 0.86.3, React 19.2.3, New Architecture, dev build, iOS 16.4+, Android API 28+ |
| Không hỗ trợ | Web, Expo Go, simulator/emulator là môi trường nghiệm thu |

---

## 0. Hiện trạng (đối chiếu code thật, 2026-12-09)

| # | Hiện trạng | File | Vấn đề production |
|---|---|---|---|
| H1 | 4 steps rời rạc: Capture -> Trim -> Edit -> Publish | `screens/video-composer-runtime.tsx:390-485` | User trim xong qua Edit mất context, học 2 toolbar |
| H2 | 2 preview engine khác nhau: Trim dùng `expo-video VideoView`, Edit dùng Skia `useVideoComposition` | `components/trim-step.tsx:70`, `components/overlay-canvas.tsx:86` | Màu/fit/frame lệch, double thumbnail, double seek bug |
| H3 | Stage centered có padding, không full-bleed | `components/edit-step.tsx:117-124` | Không giống TikTok, preview nhỏ, phí không gian |
| H4 | `layerList` ngang trùng với selection-box trên canvas | `components/edit-step.tsx:374-483` | Chrome thừa, vi phạm Content-first F1 |
| H5 | Timeline + VolumeSlider dùng `PanResponder` + `setState` per-frame | `components/timeline.tsx:131`, `components/volume-slider.tsx:59` | Jank trên Android yếu, vi phạm animation skill |
| H6 | Mỗi step tự vẽ TopBar, không stepper | `trim-step.tsx:233`, `edit-step.tsx:285`, `publish-step.tsx:261` | Lạc trong flow, back/close không nhất quán |
| H7 | Hardcode `black/white` trên nền camera | `capture-step.tsx:414`, `trim-step.tsx:408`, `edit-step.tsx:763` | Vỡ token-only, contrast phụ thuộc video sau lưng |
| H8 | Draft `lastStep: trim\|edit\|publish` | `types.ts`, `lib/draft-schema.ts` | Resume `trim->edit` vô nghĩa sau khi gộp |
| H9 | Cover là step riêng trong Trim + lặp lại ở Publish | `trim-step.tsx:333`, `publish-step.tsx:324` | 2 nơi chọn cover, dễ stale |

TikTok thật: `Capture / Editor-hub / Publish`. Editor-hub = 1 preview full-bleed chạy liên tục + timeline luôn hiện + tool đổi panel đáy. Trim là mode của timeline, Cover là sheet, không phải màn.

---

## 1. Quyết định đã chốt

| # | Quyết định | Giá trị | Hệ quả |
|---|---|---|---|
| E-D1 | Số màn | **3 screens: Capture / Editor / Publish** | Xóa Trim dạng screen, giữ route `/video-composer` duy nhất |
| E-D2 | Preview duy nhất | **Skia `useVideoComposition` cho cả trim + overlay** | Bỏ `VideoView` trong editor, hết lệch màu/fit |
| E-D3 | Layout | **Full-bleed 9:16, chrome translucent** | Stage = `windowWidth x windowHeight`, tool floating |
| E-D4 | Trim | **Ẩn mặc định, bấm icon Trim mới hiện** | Trim là lựa chọn, không phải màn; exclusive 1 panel |
| E-D5 | Cover | **Chỉ ở Publish** | Bỏ Cover khỏi Editor toolbar/timeline; Publish là nơi duy nhất chọn cover |
| E-D6 | Toolbar | **Dọc mép phải: Text / Sticker / Audio / Trim** | Bỏ Draw; Fit thành badge toggle trên preview, không chiếm toolbar |
| E-D6 | Gesture thread | **Gesture-handler + SharedValue, cấm PanResponder** | 60fps, không `setState` trong `onUpdate` |
| E-D7 | Press/haptic | **`PressableScale` + haptic util, 1/commit** | Đúng feel-spec §6.1 |
| E-D8 | Draft | **`lastStep: edit\|publish`, migrate `trim->edit`** | Resume đơn giản, không export lại khi mở lại |
| E-D9 | Token | **Không hardcode đen/trắng, dùng scrim `overlay`** | Contrast đạt trên mọi frame |
| E-D10 | Route | **Giữ thin route + lazy runtime + capability gate** | Không đụng `video-composer-screen.tsx` shell |

---

## 2. Anatomy đích (TikTok-like, toolbar dọc phải)

```text
┌─ Editor-hub (full-bleed Skia) ─────────────────┐
│ [X]              00:12/00:37        [Next]      │ ← translucent, scrim
│                                                 │
│              9:16 preview                  [Text]│
│         (tap=select, drag=move,         [Sticker]
│          pinch=scale, rotate,            [Audio]│
│          double-tap text=edit)            [Trim]│ ← dọc phải, 48pt, exclusive
│                                                 │
│ [play]                              [fit badge] │
│─────────────────────────────────────────────────│
│ [trim panel: chỉ hiện khi bấm Trim]             │ ← thumbs + window + playhead
│   [start 00:03] [==== window ====] [end 00:18]   │
└─────────────────────────────────────────────────┘
  Mặc định: không timeline, preview sạch kiểu TikTok.
  Bấm Trim -> panel trượt lên từ đáy, exclusive (đóng Audio/Text).
  Bấm lại Trim / X / Next -> đóng panel, giữ trim đã chọn.
  Text -> TextEditorSheet (formSheet)
  Audio -> AudioSheet (formSheet)
  Cover: KHÔNG ở Editor, chỉ ở Publish.
```

Quy tắc:

1. Preview không unmount khi đổi tool. Trim panel là overlay đáy, không đẩy preview.
2. `Next` disabled khi `duration < 1s` hoặc metadata invalid. `testID` đổi hẳn sang `video-editor-*`, sửa Maestro cùng PR (không giữ alias).
3. Cover custom = sheet, không chặn Next. Publish đọc cùng `draft.cover`.
4. Audio/voice record pause preview hoặc play muted như spec §8.3, không tắt engine.
5. Keyboard (TextEditor) dùng `keyboard-controller`, preview giữ nguyên size, panel đẩy lên.
6. Reduce motion: autoplay preview tắt khi mở editor nếu `useReducedMotion`, vẫn cho play thủ công.

---

## 3. Engine + data

### 3.1 Preview thống nhất

- Một `composition` duy nhất từ `buildComposition({ sourcePath, trim, audio })`.
- Trim loop bằng Skia `compositionStartTime/duration`, không dùng `VideoView.currentTime` poll 10Hz như `trim-step.tsx:123`.
- Thumbnails timeline: 1 pipeline `generateThumbnailsAsync` 10 mốc trong trim window, `maxWidth 120`, stale-request guard giữ nguyên.
- `drawFrame` chung preview/export, overlay từ SharedValue mirror, commit vào draft khi gesture `onEnd` (giữ pattern `overlay-canvas.tsx:119-129`).

### 3.2 Draft migration

- `lastStep: "trim"` cũ -> migrate thành `"edit"` khi load (1 hàm `migrateLastStep` + test).
- Resume rule mới: `draftId` mở thẳng Editor, bỏ qua Capture. `publish thiếu export -> edit` giữ nguyên.
- Không đổi `trim 100ms / 1s-60s`, `cover.timeMs`, `fit`, `overlays`, `audio`, `clientPostId`.

---

## 4. File map

```text
E1 — Chrome + stepper + token cleanup
  TẠO src/features/video-composer/chrome/editor-chrome.tsx
  TẠO src/features/video-composer/chrome/stepper.tsx
  TẠO src/features/video-composer/chrome/__tests__/stepper.test.ts
  SỬA src/features/video-composer/screens/video-composer-runtime.tsx  # dùng chrome chung
  SỬA src/shared/ui/index.ts + lab/design-lab-screen.tsx              # đăng ký chrome nếu dùng chung

E2 — Trim panel rewrite (Gesture, không PanResponder)
  SỬA src/features/video-composer/components/timeline.tsx            # Gesture.Pan, SharedValue, readout start/end, chỉ mount khi Trim active
  SỬA src/features/video-composer/lib/trim.ts                        # giữ nguyên math, thêm helper display
  SỬA src/features/video-composer/components/__tests__/trim-step.test.tsx

E3 — Editor-hub (gộp Trim + Edit, toolbar dọc)
  TẠO src/features/video-composer/screens/editor-screen.tsx          # full-bleed hub + toolbar dọc Text/Sticker/Audio/Trim + trim panel toggle
  TẠO src/features/video-composer/components/trim-panel.tsx          # tách từ trim-step: thumbs + window + playhead + start/end readout
  SỬA src/features/video-composer/components/overlay-canvas.tsx      # full-bleed size, draw-area = stage
  SỬA src/features/video-composer/components/edit-step.tsx           # thành panel trong hub hoặc xóa sau E3
  XÓA src/features/video-composer/components/trim-step.tsx           # sau khi hub pass
  XÓA src/features/video-composer/components/draw-canvas.tsx         # bỏ Draw: không cho vẽ mới, vẫn render drawing cũ
  SỬA src/features/video-composer/hooks/use-overlay-editor.ts        # bỏ addStroke/setDrawing mới, giữ remove/render cũ + onChange debounce
  SỬA src/features/video-composer/types.ts + lib/draft-schema.ts     # lastStep edit|publish + migrate

E4 — Cover chỉ ở Publish
  SỬA src/features/video-composer/components/publish-step.tsx        # nơi duy nhất chọn cover, dùng cover-sheet
  TẠO src/features/video-composer/components/cover-sheet.tsx         # 10 frame trong trim window, selected border + check
  XÓA cover grid trong trim-step/editor (đã xóa ở E3)

E5 — VolumeSlider + AudioSheet native hóa
  SỬA src/features/video-composer/components/volume-slider.tsx       # Gesture hoặc @expo/ui Slider
  SỬA src/features/video-composer/components/audio-sheet.tsx         # keyboardShouldPersistTaps, maxHeight
  SỬA src/features/video-composer/components/text-editor-sheet.tsx   # keyboard-controller
  SỬA src/features/video-composer/components/sticker-sheet.tsx       # selected kép (màu + check)

E6 — Capture + Publish khớp hub + Maestro/e2e
  SỬA src/features/video-composer/components/capture-step.tsx        # scrim, ring opacity, EmptyState permission
  SỬA src/features/video-composer/components/publish-step.tsx        # chrome chung, progress số, error cố định
  SỬA e2e/flows/video-composer.yaml
  SỬA src/features/video-composer/components/__tests__/*.test.tsx
```

Xóa hẳn sau E3: `trim-step.tsx` dạng screen, `VideoView` preview trong editor, `PanResponder` trong timeline/volume, `layerList` ngang.

---

## 5. Thứ tự PR và gate

### E1 — Chrome + stepper + token cleanup (S)

Việc: `EditorChrome` (Back/Stepper/Next), scrim token, thay `Pressable` bằng `PressableScale`, xóa `black/white` hardcode ở capture/trim/edit.
Gate: Design Lab light/dark, `check:tokens` xanh, không đổi hành vi trim/edit.

### E2 — Timeline rewrite (M)

Việc: `Gesture.Pan` cho start/end/window/playhead, `SharedValue` + `useAnimatedStyle`, readout `start/end`, haptic tại mốc 1s/60s, a11y `adjustable` giữ nguyên.
Gate: drag 60fps trên Android 4GB, không `setState` trong `onUpdate`, unit `trim.ts` xanh.

### E3 — Editor-hub (L, PR lõi)

Việc: tạo `editor-screen.tsx` full-bleed Skia, toolbar dọc phải Text/Sticker/Audio/Trim (bỏ Draw, Cover sang Publish), trim panel ẩn mặc định bấm mới hiện exclusive 1 panel, migrate `trim->edit`, xóa `trim-step` screen + bỏ Draw mới (vẫn render drawing cũ).
Gate: preview liên tục khi đổi tool, overlay không mất khi trim, resume draft cũ `trim` vẫn mở được Editor, Maestro sửa sang `video-editor-*` cùng PR.

### E4 — Cover chỉ ở Publish (S)

Việc: `cover-sheet.tsx` chỉ dùng ở Publish, selected = border + check, TTL/optional giữ nguyên contract. Editor không có Cover.
Gate: chọn/bỏ cover không chặn Post, publish không cover vẫn pass.

### E5 — Audio/Text/Sticker native hóa (M)

Việc: Slider native, sheet keyboard đúng, selected kép màu+icon.
Gate: TalkBack/VoiceOver điều chỉnh volume được, record voice-over không crash preview, dynamic-type 130% không vỡ.

### E6 — Capture + Publish khớp + e2e (M)

Việc: Capture scrim + EmptyState, Publish chrome chung + progress số + error cố định + confirm-hủy khi busy, cập nhật `video-composer.yaml`.
Gate: full flow Capture->Editor->Publish trên dev-client iOS+Android, kill/resume giữa chừng giữ draft.

---

## 6. Verify chung

```bash
pnpm typecheck
pnpm lint
pnpm exec eslint .
pnpm test -- --ci
pnpm check:tokens
pnpm lint:boundaries
```

Boundary greps:

```bash
rg "PanResponder" src/features/video-composer # = 0 sau E2/E5
rg '"black"|"white"' src/features/video-composer/components # = 0 sau E1 (trừ comment)
rg "VideoView" src/features/video-composer/components # = 0 trong editor sau E3 (giữ ở feed playback)
rg "setQueryData" src/features # = 0
```

Device QA mỗi PR Editor: iPhone + Pixel, light/dark, 360–430pt, reduce-motion on/off, flick/interrupt timeline, rotate/pinch overlay, record voice + preview muted.

---

## 7. Rủi ro

| Rủi ro | Mức | Giảm thiểu |
|---|---|---|
| Skia trim loop không chính xác 100ms như VideoView | Cao | So sánh `trimDurationMs` vs output duration ±1 frame trên máy thật trước E3 |
| Gesture overlay vs timeline conflict | Cao | `Simultaneous + Exclusive(doubleTap)`, QA flick/interrupt |
| Full-bleed tràn safe-area/keyboard | Trung | `useSafeAreaInsets` + `keyboard-controller`, test dynamic-type lớn |
| Migrate `lastStep trim->edit` làm mất draft cũ | Trung | Unit migrate + QA mở draft cũ 3 loại (trim/edit/publish) |
| Maestro vỡ vì đổi testID hẳn sang `video-editor-*` | Trung | Đổi hẳn theo chốt, sửa flow cùng PR E3/E6, không giữ alias |
| Bỏ Draw làm user cũ mất công cụ | Thấp | Vẫn render drawing cũ, chỉ khóa vẽ mới; ghi release note |

---

## 8. Definition of Done

- [ ] Không còn `trim-step` dạng screen; Editor-hub 1 preview Skia xuyên suốt, trim ẩn mặc định bấm mới hiện.
- [ ] Toolbar dọc phải Text/Sticker/Audio/Trim; bỏ Draw mới (vẫn render cũ); Cover chỉ ở Publish.
- [ ] Không còn `PanResponder` trong composer; gesture 60fps, không setState per-frame.
- [ ] Không hardcode đen/trắng; contrast icon ≥3:1, text ≥4.5:1 trên scrim.
- [ ] Draft cũ `trim` resume thành `edit` không mất dữ liệu.
- [ ] Publish/Export pipeline không đổi output 1080×1920.
- [ ] Maestro `video-composer.yaml` pass; unit trim/overlay/draft xanh.
- [ ] Ảnh light/dark 360–430pt + video device QA trong PR E3/E6.
- [ ] `typecheck/lint/eslint/test/check:tokens/lint:boundaries` xanh.

---

## 9. Trạng thái

| Mục | Trạng thái | Size | Ghi chú |
|---|---|---|---|
| E1 — Chrome + stepper + token | [x] | S | Nền cho hub — xong |
| E2 — Timeline rewrite | [x] | M | Gesture, không PanResponder — xong |
| E3 — Editor-hub (gộp Trim+Edit) | [x] | L | PR lõi, toolbar dọc, trim toggle, bỏ Draw mới — xong |
| E4 — Cover chỉ ở Publish | [x] | S | 1 nơi duy nhất — xong |
| E5 — Audio/Text/Sticker native | [x] | M | Slider + keyboard + a11y — xong |
| E6 — Capture/Publish khớp + e2e | [x] | M | Đóng flow TikTok 3 màn — xong |

---

## 10. Quyết định đã chốt với bạn (2026-12-09)

1. Trim ẩn mặc định, bấm icon mới hiện panel đáy exclusive — chốt.
2. Toolbar dọc phải: Text/Sticker/Audio/Trim. Bỏ Draw mới (vẫn render drawing cũ). Cover chuyển hẳn sang Publish — chốt.
3. `testID` đổi hẳn sang `video-editor-*`, sửa Maestro cùng PR — chốt.
4. Fit giữ dạng badge toggle trên preview, không chiếm toolbar.
