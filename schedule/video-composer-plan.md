# Plan Video Composer (VC0 → VC5)

> Spec nguồn: `docs/spec/video-composer.md` v1.1 (Approved). File này **không đổi quyết định** trong spec.
> Nhiệm vụ của plan: chia PR, thứ tự phụ thuộc, file chạm, cách verify, gate go/no-go.
> Mỗi mục `VC*.x` = **1 PR độc lập**. Không gộp 2 mục vào một PR.
> Nếu code buộc phải khác spec, ghi quyết định vào §12 rồi sửa spec ở PR docs riêng — không sửa spec trong PR feature.

| Trường | Giá trị |
|---|---|
| Spec | `docs/spec/video-composer.md` v1.1 Approved |
| Trạng thái plan | Phase 5 code landed (VC5.1–VC5.4) — chờ device gates |
| Ngày | 2026-11-09 |
| Phạm vi | Video post dọc: capture/trim/overlay/audio/draft/export/publish/feed |
| Liên quan | `docs/design-system.md`, `docs/feel-spec.md`, `AGENTS.md`, `schedule/f7b-video-backend-plan.md`, `architecture.md` |
| Nền tảng | Expo SDK 57, RN 0.86.3, React 19.2.3, New Architecture, dev build, iOS 16.4+, Android API 28+ |
| Không hỗ trợ | Web, Expo Go, simulator/emulator là môi trường nghiệm thu |

> **Tiến độ Phase 5 (2026-11-09):** code VC5.1–VC5.4 đã landed: a11y (stage label duration/overlay count, layer list chọn/xóa, trim handles `adjustable` ±100 ms, record label + elapsed, announce export/publish xong/lỗi, touch target 44), i18n en/vi/es + `formatClock` theo locale, haptics medium/success/error qua helper; preview memory tier (`configureVideoMemory` một lần/runtime + `maxLongSide` 1280/960) và analytics đủ event §17 (composer opened, source selected, trim committed, overlay added, draft saved/resumed) với bucket duration/resolution/age; logger redact thêm path/uri/url/caption; kill switch `video-upload` chặn deep-link composer; E2E flows `video-composer`/`video-drafts`/`video-permissions`, cập nhật `composer*` sang Create menu; xóa spike route + `features/video-composer/spike`. `typecheck`/`lint`/`lint:boundaries`/`check:tokens` xanh; `src/features/video-composer` 128/128 pass. **Chưa chạy:** device gate a11y (VoiceOver/TalkBack), perf/memory/binary size, device matrix, E2E trên máy thật. **Lưu ý:** `pnpm test` toàn repo vẫn fail do môi trường (`expo-splash-screen` → `NativeSourceCode.scriptURL` null) + 2 test `post-body-link` có sẵn, không do Phase 5.
>
> **Tiến độ Phase 4 (2026-11-09):** code VC4.1–VC4.3 đã landed: upload video (`uploadVideoMedia`, metadata multipart, timeout 10 phút, không auto-retry) + `createVideoPostRemote` (`Idempotency-Key`, `video` body, schema riêng) + publish orchestration cover → video → post với map lỗi §11.5; publish screen (export → upload, offline, retry, keep-awake, abort khi background, resume rule §9.4); drafts screen (list/resume/delete/delete-all, max 20, cleanup một lần/ngày lúc app start); `client.RequestOptions.signal` compose với timeout. `typecheck`/`lint`/`lint:boundaries`/`check:tokens` xanh; test mới (publish, upload-video, publish-step, drafts, cleanup, schema) 22/22 pass; toàn bộ `src/features/video-composer` 142/142 pass. **Chưa chạy:** device gate publish/upload thật + kill/resume sau upload — cần máy thật + backend. **Chưa làm:** VC4.4 contract sync (chờ backend chốt OpenAPI).
>
> **Tiến độ Phase 3 (2026-11-09):** code VC3.1–VC3.3 đã landed: catalog 10 track m4a dev-only (synthetic, CC0, `assets/music/LICENSE`), copy asset vào draft, audio sheet (original/music volume + preview, voice-over 3-2-1, audio session), export multi-track sau `VIDEO_MULTITRACK_AUDIO`, và bỏ music/voice + warning khi file mất. `typecheck`/`lint`/`lint:boundaries`/`check:tokens` xanh; 109 test `src/features/video-composer` pass. **Chưa chạy:** audio acceptance gate VC3.3 trên máy thật (drift < 100 ms, loa/tai nghe/Bluetooth, interrupt cuộc gọi) — cần device.
>
> **Tiến độ Phase 2 (2026-11-09):** code VC2.1–VC2.3 đã landed: pure overlay model/geometry/draw dùng chung preview + export, asset registry base64 (3 font OFL + 3 pack × 8 sticker CC0), edit stage với text sheet/gesture/undo-redo/fit, sticker sheet và draw static. `typecheck`/`lint`/`lint:boundaries`/`check:tokens` xanh; `pnpm test` riêng `src/features/video-composer` 81/81 pass. **Chưa chạy:** device gate WYSIWYG (drag ≥ 50 fps, overlay preview/export lệch ≤ 1 px) — cần máy thật.
>
> **Tiến độ P0 (2026-11-08):** code VC0.1 (pin deps, patch Skia, verify script), VC0.2 (native config + MediaPipeline v2), VC0.3 (spike screen + dev route + capability gate) đã landed. `typecheck`/`lint`/`boundaries`/`tokens`/`verify:skia-patch` xanh. `pnpm test`: 554/557 pass; 3 test trong `post-owner-menu` + `post-body-link` fail sẵn do `@expo/ui` bottom sheet/act (tái hiện cả khi hạ reanimated/worklets về bản cũ — không do P0). **Chưa chạy:** `expo prebuild` + rebuild dev client iOS/Android và device gate VC0.3 — cần máy thật.

---

## 0. Hiện trạng đối chiếu code (2026-11-08, không đoán)

| Hạng mục | Trạng thái thật |
|---|---|
| Engine | **Chưa cài** `react-native-skia-webgpu-video`, `react-native-skia`, `react-native-webgpu`; chưa có `patches/`, chưa có `scripts/verify-skia-patch.mjs` |
| Reanimated / Worklets | `4.5.1` / `0.10.1` — cần nâng `4.5.3` / `0.11.3` theo spec |
| Expo deps | Có `expo-asset`, `expo-image-picker`, `expo-video`, `expo-audio`; **thiếu direct** `expo-camera`, `expo-build-properties`, `expo-keep-awake`, `expo-file-system` |
| Native config | `app.config.ts` chưa có `react-native-webgpu`, `expo-build-properties`, `expo-camera`; chưa có `plugins/with-video-composer.js` |
| MediaPipeline | Chỉ có `getVideoMetadata` trả width/height/duration/fileSize. **Chưa có** rotation/codec/bitDepth/isHdr/hasAudio và **chưa có** `generateThumbnail` |
| Metadata fallback | `src/shared/media/video-info.ts` đã có fallback picker + sanitize; sẽ mở rộng, không viết lại |
| Picker | `picker.ts` có `takeVideo` (ImagePicker OS camera, cap 90s) nhưng composer không dùng; `pickFromLibrary` chưa expose `videoMaxDuration` |
| Draft storage | `src/shared/storage/db/drafts.ts` có `saveDraft/loadDraft/deleteDraft`; key regex `[A-Za-z0-9._-]+`; **chưa có** draft index/schema video |
| Create tab | `GlassTabBar.onCreate` đang `router.push("/composer")`; `(create)/create.tsx` redirect `/composer`; **chưa có** Create menu |
| Routes | `(modals)` có composer/media-viewer/report/edit-post/edit-profile; **chưa có** video-composer/create-menu; `(shared)` chưa có video-drafts |
| Post entity | `PostMedia = { kind, url }`; `Post` **chưa có** `video`. `parsePost` fail → `null` + warn |
| Feed video | `PostVideo`/`SharedVideoView` đang fixed `aspectRatio: 16/9`; `SharedVideoView` đã có `posterUrl` nhưng `PostVideo` chưa truyền; chưa có prop `aspectRatio` |
| Mock | `mock-handlers.ts` đã nhận `kind=video`, có `MOCK_VIDEO_URL`; response upload chưa có metadata video, post tạo mới chưa có `video` |
| Analytics | `events.ts` chưa có event video |
| i18n / icon | `src/shared/i18n/locales/{en,vi,es}.json` có; `icon-map.ts` thiếu icon cho menu/tool video (film/text/draw/music/crop…) |
| Feature flag | Đã có `video-upload` (development/preview = true, production = false) — dùng làm kill switch local |
| Storage quyền | `plugins/with-titan-permissions.js` đã khai báo CAMERA, RECORD_AUDIO, READ_MEDIA_IMAGES/VIDEO |
| API client | `RequestOptions` có `timeoutMs` (default 10s) nhưng **chưa có** `signal` để cancel upload |
| Tests | Jest + Maestro 14 flow; `composer.yaml`, `composer-steps.yaml` phụ thuộc entry Create hiện tại → phải cập nhật |
| Assets | `assets/music/` và `assets/overlay/` **chưa tồn tại**; cần source + license trước khi code UI |

---

## 1. Nguyên tắc thi công

1. **Spec là nguồn quyết định**, plan chỉ chia việc. Không tự đổi phạm vi (multi-clip, timed overlay, remote music…).
2. **Tầng dưới trước**: dependency/native → capability gate → storage → capture/trim/export → overlay → audio → publish/drafts → hardening.
3. **Route mỏng**: `src/app` chỉ glue screen. Không fetch, không domain logic trong route.
4. **Boundary một chiều**: `features/video-composer` chỉ import `entities/*` + `shared/*`. Không import `features/composer` hoặc feature khác. Create menu là component dumb nhận callback; route `src/app` quyết định navigation.
5. **Không phá composer photo/text, outbox, feed cũ, web shell**. Mọi thay đổi feed/entity phải backward-compatible.
6. **Không sửa tay file vendored** `openapi/openapi.json`; khi backend chốt dùng `pnpm contract:sync` → `pnpm contract:verify` → `pnpm codegen`.
7. **Không hand-edit native**: `android/`, `ios/` không commit; native qua `app.config.ts` + `plugins/` + `modules/`.
8. **Mỗi PR xanh**:
   ```bash
   pnpm typecheck
   pnpm lint
   pnpm lint:boundaries
   pnpm check:tokens
   pnpm test -- --ci
   ```
   PR chạm contract/schema thêm `pnpm contract:verify`.
9. **PR native phải ghi rõ đã rebuild dev client** (iOS + Android) và test trên máy thật.
10. **Không thêm dependency ngoài spec**. Version pin exact.

---

## 2. Thứ tự và phụ thuộc

```text
VC0.1 Deps pin + Skia patch + verify script
  └─> VC0.2 Native config + MediaPipeline v2 + prebuild/dev build
        └─> VC0.3 Engine spike (GO / NO-GO)
              └─> VC1.1 Capability gate + composer shell
                    ├─> VC1.2 Create menu + entry wiring
                    ├─> VC1.3 Draft repository (internal)
                    │     └─> VC1.4 Capture + source ingestion
                    │           └─> VC1.5 Trim + thumbnails + cover point
                    │                 └─> VC1.6 Composition + export silent + cover
                    │                       ├─> VC2.1 Overlay model + assets
                    │                       │     └─> VC2.2 Edit stage + text
                    │                       │           └─> VC2.3 Sticker + draw
                    │                       └─> VC3.1 Audio model + catalog
                    │                             └─> VC3.2 Audio UI + voice-over
                    │                                   └─> VC3.3 Export audio + audio gate
                    └─> VC1.7 Post entity + feed playback (độc lập, có thể chạy sớm)

VC1.6 + VC1.7 + VC3.3
  └─> VC4.1 Upload/publish API + idempotency
        └─> VC4.2 Publish screen
              └─> VC4.3 Drafts screen + cleanup
                    └─> VC4.4 Contract sync (khi backend chốt)

Toàn bộ UI
  └─> VC5.1 A11y + i18n + motion/haptics
  └─> VC5.2 Perf + memory + React Compiler + binary size
  └─> VC5.3 Analytics audit + security/logging + flags/rollout
  └─> VC5.4 E2E Maestro + device matrix + xóa spike route
```

**Có thể chạy song song:** VC1.7 (entity/feed) với VC1.2–VC1.6; VC2.x với VC3.x sau khi VC1.6 xong (nhưng audio gate vẫn chặn release).

---

## 3. Phase 0 — Native foundation và go/no-go

### VC0.1 — Pin dependency, patch Skia, guard script

**Mục tiêu:** cài đúng bộ beta.4, patch `react-native-skia@3.7.4`, CI phát hiện patch trôi.

**Chạm file**

```text
SỬA:
  package.json                 # deps exact, expo.install.exclude, postinstall
  pnpm-lock.yaml
  pnpm-workspace.yaml          # pnpm 11: patchedDependencies + overrides + allowBuilds
TẠO:
  patches/react-native-skia@3.7.4.patch
  scripts/verify-skia-patch.mjs
```

**Việc**

1. Pin exact:
   - `react-native-skia@3.7.4` (không scope `@shopify`)
   - `react-native-webgpu@0.19.0`
   - `react-native-skia-webgpu-video@0.1.0-beta.4`
   - `react-native-reanimated@4.5.3`, `react-native-worklets@0.11.3`
   - `react-native-webgpu-dawn@157.0.0` qua `overrides` trong `pnpm-workspace.yaml`
2. `expo.install.exclude` cho reanimated/worklets để `expo install --check` không hạ version.
3. Port 3 hunk từ `node_modules/react-native-skia-webgpu-video/patches/react-native-skia+3.7.4.patch` sang patch package-relative; bỏ prefix `node_modules/react-native-skia/`.
4. `scripts/verify-skia-patch.mjs`: kiểm tra 3 file chứa symbol đã patch + so SHA-256; fail CI nếu lệch.
5. `postinstall`: `pnpm codegen && node scripts/verify-skia-patch.mjs`.
6. **Không** dùng `pnpm exec skia-video-patch-canvas` trong postinstall mặc định.

**Verify**

```bash
pnpm install
node scripts/verify-skia-patch.mjs
pnpm typecheck
pnpm lint
pnpm test -- --ci
```

**Gate:** patch verify xanh; không import engine ở bất kỳ file app nào trong PR này.

---

### VC0.2 — Native config, MediaPipeline v2, rebuild dev client

**Mục tiêu:** binary có WebGPU/Skia/camera và native `generateThumbnail`; prebuild theo CNG.

**Chạm file**

```text
SỬA:
  app.config.ts
  modules/media-pipeline/src/MediaPipeline.types.ts
  modules/media-pipeline/src/MediaPipelineModule.ts
  modules/media-pipeline/src/MediaPipelineModule.web.ts
  modules/media-pipeline/ios/MediaPipelineModule.swift
  modules/media-pipeline/android/src/main/java/expo/modules/mediapipeline/MediaPipelineModule.kt
TẠO:
  plugins/with-video-composer.js
```

**Việc**

1. `app.config.ts` plugins đúng thứ tự spec:
   - `react-native-webgpu` **trước** `expo-build-properties` (override minSdk 26 → 28)
   - `expo-build-properties`: Android `minSdkVersion: 28`; iOS `deploymentTarget: "16.4"`
   - `expo-camera`: `recordAudioAndroid: true`, `barcodeScannerEnabled: false`
   - `with-titan-permissions` sau `expo-camera`
   - `with-video-composer` cuối
2. `with-video-composer.js`: iOS `CADisableMinimumFrameDurationOnPhone = true`; **không** thêm background audio mode; không hardcode permission message.
3. Mở rộng `VideoMetadata`:
   ```ts
   rotationDegrees: 0 | 90 | 180 | 270;
   codec: string | null;
   bitDepth: 8 | 10 | null;
   isHdr: boolean | null;
   hasAudio: boolean;
   ```
4. Thêm native `generateThumbnail({ inputPath, timeMs, outputPath, maxWidth, maxHeight, quality })`:
   - iOS: `AVAssetImageGenerator`, `appliesPreferredTrackTransform = true`, JPEG.
   - Android: `MediaMetadataRetriever`, xử lý rotation, JPEG.
   - Chạy off JS thread; web stub trả reject/không hỗ trợ.
5. Rebuild:
   ```bash
   pnpm exec expo prebuild --clean
   pnpm android
   pnpm eas:ios:dev
   ```
6. Ghi lại binary size trước/sau + thời gian build.

**Verify**

- iOS dev build + Android dev build xanh; app cũ vẫn mở (chưa import engine).
- Smoke trên máy thật: metadata video có rotation/codec/HDR/audio; generateThumbnail ra JPEG đúng frame.
- `pnpm typecheck`, `pnpm lint`, `pnpm test -- --ci`.

**Gate:** native module mới chạy được trên iOS + Android thật. Nếu `generateThumbnail` fail trên một platform → dừng, sửa trước khi làm UI.

---

### VC0.3 — Engine spike (GO / NO-GO)

**Mục tiêu:** chứng minh preview + export silent + memory ổn định trước khi làm UI. Đây là **cổng go/no-go** của toàn feature.

**Chạm file**

```text
TẠO:
  src/features/video-composer/lib/engine-availability.ts   # bản sớm
  src/features/video-composer/spike/video-spike-screen.tsx
  src/app/(shared)/video-spike.tsx                         # dev-only, xóa ở VC5.4
SỬA:
  src/app/(shared)/_layout.tsx                             # đăng ký route spike (dev-only)
```

**Việc**

1. `isVideoEngineAvailable()`:
   ```ts
   Platform.OS !== "web" &&
   TurboModuleRegistry.get("ReactNativeSkiaVideo") != null &&
   MediaPipeline supports generateThumbnail
   ```
2. Lazy import engine **chỉ** trong route spike; shell/route không import trực tiếp.
3. Test 1 clip ngắn:
   - `configureVideoMemory({ maxBytes })` theo tier.
   - Preview 9:16, loop, overlay rỗng.
   - Export silent `1080×1920 / 30fps / H.264 / 8 Mbps`.
   - Đo `getVideoResourceStats()`, thời gian export, cold start delta.
4. Chạy tối thiểu: iPhone 15 Pro, Pixel 8a, một máy 4 GB RAM.
5. Ghi số đo vào PR description.

**Verify / gate**

| Gate | Ngưỡng |
|---|---|
| Preview | ≥ 30 fps trên Pixel 8a + iPhone 15 Pro |
| Export 60s | ≤ 2× realtime |
| RAM 4 GB | không OOM với clip 60s |
| Cold start | tăng ≤ 200 ms do lazy import |
| Export file | MP4 mở được bằng player ngoài |

**Nếu fail bất kỳ gate:** dừng wave, báo product; **không** làm UI.

---

## 4. Phase 1 — Entry, capture, trim, export silent

### VC1.1 — Capability gate + composer shell + route

**Mục tiêu:** mở được `/video-composer` an toàn trên binary cũ; hiện fallback thay vì crash.

**Chạm file**

```text
TẠO:
  src/features/video-composer/index.ts
  src/features/video-composer/types.ts
  src/features/video-composer/lib/engine-availability.ts
  src/features/video-composer/hooks/use-video-engine.ts
  src/features/video-composer/screens/video-composer-screen.tsx
  src/features/video-composer/screens/video-composer-runtime.tsx   # placeholder
  src/features/video-composer/screens/__tests__/video-composer-shell.test.tsx
  src/app/(modals)/video-composer.tsx
SỬA:
  src/app/(modals)/_layout.tsx
  src/shared/analytics/events.ts
  src/shared/i18n/locales/{en,vi,es}.json
```

**Việc**

1. Shell chỉ import module an toàn; runtime qua `React.lazy(() => import("./video-composer-runtime"))`.
2. `ErrorBoundary` bắt lỗi `install()` / `frameProtocolVersion` → fallback "Rebuild/Update the app".
3. Route params đúng spec:
   ```ts
   type VideoComposerParams = { draftId?: string; mode?: "capture" | "library" };
   ```
   Không truyền source URI qua params.
4. Modal presentation: full-screen, `headerShown: false`, `gestureEnabled: false`.
5. Event `video_engine_unavailable` khi fallback.
6. Test: engine absent (mock TurboModule = null) → app mở, fallback hiện, không crash.

**Verify**

```bash
pnpm typecheck && pnpm lint && pnpm test -- --ci
```

- Cài dev client **cũ** (không có native module) → app vẫn mở; chỉ fallback.

**Gate:** không crash khi thiếu native module.

---

### VC1.2 — Create menu + Create tab + hrefs

**Mục tiêu:** Create tab mở menu Video / Photo or text / Drafts; composer photo/text không đổi.

**Chạm file**

```text
TẠO:
  src/app/(modals)/create-menu.tsx
  src/features/composer/components/create-menu-sheet.tsx
  src/shared/config/hrefs.ts
  src/features/composer/components/__tests__/create-menu-sheet.test.tsx
SỬA:
  src/app/(modals)/_layout.tsx
  src/app/(app)/_layout.tsx
  src/app/(app)/(create)/create.tsx
  src/features/composer/index.ts
  src/shared/ui/icons/icon-map.ts
  src/shared/i18n/locales/{en,vi,es}.json
```

**Việc**

1. Menu dumb, 3 row icon + title + subtitle, height ≥ 56, icon 24. Nhận callbacks `onVideo/onPost/onDrafts`; **không** import feature khác.
2. Route `src/app/(modals)/create-menu.tsx` glue navigation:
   - Video → `/video-composer`
   - Photo or text → `/composer`
   - Drafts → `/video-drafts`
3. `GlassTabBar.onCreate` đổi `router.push("/composer")` → `router.push("/create-menu")`.
4. `(create)/create.tsx` fallback redirect về `/create-menu`.
5. `hrefs.ts` thêm `createMenu`, `videoComposer`, `videoDrafts`.
6. Engine unavailable hoặc flag `video-upload` tắt: Video/Drafts disabled + subtitle; Photo or text vẫn hoạt động.
7. Analytics `video_composer_opened` chỉ track khi vào composer thật (không track ở menu).
8. Cập nhật Maestro flows `composer.yaml`, `composer-steps.yaml` nếu entry đổi.

**Verify**

- Component test 3 trạng thái: engine available / unavailable / web.
- Maestro: Create → Photo or text → composer cũ vẫn chạy.
- `pnpm lint:boundaries` xanh (không feature→feature).

**Gate:** composer photo/text + outbox không regression.

---

### VC1.3 — Draft repository (internal, chưa có UI Drafts)

**Mục tiêu:** có nơi lưu/đọc draft atomic trước khi capture; index đủ để Phase 4 dùng lại.

**Chạm file**

```text
TẠO:
  src/features/video-composer/lib/paths.ts
  src/features/video-composer/lib/draft-schema.ts
  src/features/video-composer/lib/draft-store.ts
  src/features/video-composer/lib/limits.ts
  src/features/video-composer/lib/errors.ts
  src/features/video-composer/hooks/use-video-draft.ts
  src/features/video-composer/lib/__tests__/draft-store.test.ts
  src/features/video-composer/lib/__tests__/paths.test.ts
SỬA:
  src/features/video-composer/types.ts
```

**Việc**

1. Paths đúng spec §9.1:
   ```
   <documentDirectory>/video-drafts/<userKey>/<draftId>/
     source.<ext>  music.m4a  voice.m4a  cover.jpg  draft.json
   <documentDirectory>/video-exports/<userKey>/<draftId>.mp4
   <documentDirectory>/video-exports/<userKey>/<draftId>.tmp.mp4
   <documentDirectory>/video-exports/<userKey>/<draftId>.cover.tmp.jpg
   ```
2. `userKey = sanitize(userId) + "." + shortHash(userId)`; `draftId` UUID.
3. SQLite keys dùng `drafts.ts` hiện có:
   - `videoDraft.<userKey>.<draftId>`
   - `videoDrafts.<userKey>` index JSON
   - Không dùng `:`.
4. Draft JSON `schemaVersion: 1` đúng §9.2; validate zod; version tương lai → "Update app", **không xóa**.
5. Atomic write `draft.json.tmp` → rename; debounce 400 ms; flush khi đổi step/background/bắt đầu export/upload/đóng.
6. Save lỗi → banner + giữ state RAM; **không** silently catch.
7. Index summary: id, updatedAt, durationMs, coverPath, captionPreview, exportStatus; max 20.
8. Kiểm tra API `expo-file-system` SDK 57 trước khi code (legacy vs `File`/`Directory`); không giả định.

**Verify**

- Unit: schema validate/migrate, key sanitize/hash, atomic save/load, corrupt JSON, missing source, max 20.
- Không chạm UI.

**Gate:** draft number không mất khi kill app giữa lúc save (test trên máy thật).

---

### VC1.4 — Capture + library + metadata validation

**Mục tiêu:** quay/chọn video, copy vào draft, validate, chuyển Trim.

**Chạm file**

```text
TẠO:
  src/features/video-composer/components/capture-step.tsx
  src/features/video-composer/lib/validate-source.ts
  src/features/video-composer/components/__tests__/capture-step.test.tsx
  src/features/video-composer/lib/__tests__/validate-source.test.ts
SỬA:
  src/features/video-composer/screens/video-composer-runtime.tsx
  src/shared/media/picker.ts              # thêm videoMaxDuration / video-only options
  src/shared/media/video-info.ts          # mở rộng metadata + sanitize field mới
  src/shared/permissions/index.ts         # nếu cần API permission của expo-camera
  src/shared/i18n/locales/{en,vi,es}.json
```

**Việc**

1. `CameraView` video: portrait lock, `facing` back/front, `videoQuality="1080p"`, `videoBitrate={8_000_000}`, torch chỉ back camera.
2. Record button 72 pt + progress ring + timer mm:ss; `maxDuration: 60`; JS timer auto-stop 60s; haptics start/stop/auto-stop.
3. Đang quay: khóa flip/flash, cho stop, không cho back. App background → stop + giữ clip.
4. Library: `expo-image-picker` videos, `videoMaxDuration: 600`, `quality: 1`, `allowsEditing: false`; copy `content://` qua file-system trước khi dùng.
5. Permission matrix:
   - camera denied → giải thích + Open Settings + Choose from library
   - mic denied → quay silent + warning
   - cả hai denied → chỉ library
6. `validate-source.ts` đúng bảng §7.3: duration 1s–600s, file ≤ 500 MB, cạnh ≥ 480p, > 4096 reject, codec H.264/HEVC, HDR/10-bit reject (fail closed), chấp nhận rotation.
7. Đọc metadata **sau khi copy**; không tin metadata picker.
8. Tạo draft + index ngay sau copy; `lastStep = "trim"`.
9. Test IDs: `video-capture-view`, `video-record-button`, `video-library-button`, `video-flash-button`, `video-flip-button`.

**Verify**

- Component test: permission states, timer, max 60, mic denied.
- Device QA: quay 60s; chọn 4K ngang; copy không mất file.
- `pnpm typecheck && pnpm lint && pnpm test -- --ci`.

**Gate:** clip 60s 1080p được copy + validate + resume draft.

---

### VC1.5 — Trim + thumbnails + cover point

**Mục tiêu:** trim 100 ms, preview đúng cửa sổ, chọn cover time.

**Chạm file**

```text
TẠO:
  src/features/video-composer/components/trim-step.tsx
  src/features/video-composer/components/timeline.tsx
  src/features/video-composer/lib/trim.ts
  src/features/video-composer/components/__tests__/trim-step.test.tsx
  src/features/video-composer/lib/__tests__/trim.test.ts
SỬA:
  src/features/video-composer/screens/video-composer-runtime.tsx
  src/features/video-composer/types.ts
  src/shared/i18n/locales/{en,vi,es}.json
```

**Việc**

1. Preview loop đúng `[trimStartMs, trimEndMs)`.
2. Timeline: 10 thumbnail từ `expo-video` `generateThumbnailsAsync(times, options)` (xác nhận API SDK 57 trước khi code); handle kéo; playhead kéo; bước 100 ms.
3. Trim min 1s, max 60s; source > 60s → cửa sổ 60s kéo được; snap + haptic tại mốc 1s/60s.
4. Cover button mở sheet 10 frame trong cửa sổ trim; lưu `cover.timeMs` tương đối composition.
5. Preview mute mặc định; toggle không đổi draft.
6. Next disabled khi duration < 1s hoặc metadata invalid.
7. Stale request thumbnail bị bỏ; lỗi thumbnail hiện placeholder, không chặn trim.
8. Test IDs: `video-trim-handle-start`, `video-trim-handle-end`, `video-cover-button`, `video-play-toggle`, `video-mute-toggle`.

**Verify**

- Unit: time mapping; clamp 1s/60s.
- Component: min/max, snap, cover sheet, thumbnail stale.
- Device QA: source 4K ngang, rotation 90/270.

**Gate:** preview đúng cửa sổ; Next chỉ bật khi hợp lệ.

---

### VC1.6 — Composition + export silent + cover từ MP4 + storage check

**Mục tiêu:** export MP4 1080×1920 silent, cover JPEG đúng frame, cancel không để rác.

**Chạm file**

```text
TẠO:
  src/features/video-composer/lib/composition.ts
  src/features/video-composer/hooks/use-export.ts
  src/features/video-composer/lib/storage-guard.ts
  src/features/video-composer/lib/__tests__/composition.test.ts
  src/features/video-composer/hooks/__tests__/use-export.test.tsx
SỬA:
  src/features/video-composer/lib/draft-store.ts      # export status/path
  src/features/video-composer/lib/errors.ts
  src/features/video-composer/screens/video-composer-runtime.tsx
```

**Việc**

1. `buildComposition(source, trim, audio, fit)`:
   - video item id `"main"`, `compositionStartTime: 0`, `startTime: trimStartMs/1000`, `duration: trimDurationMs/1000`, `maxLongSide: 1920`, `audio` theo volume.
   - `lazyDecoders: true`, `framePixelFormat: "yuv"`.
2. Export options đúng §10.2: `1080×1920`, `frameRate: 30`, `bitRate: 8_000_000`, `codec: "h264"`; `outPath` `.tmp.mp4` → rename khi xong.
3. `drawFrame` pure: fill black → video theo `fit cover|contain`; overlay rỗng ở PR này; export snapshot JSON, preview sau này dùng chung function.
4. `configureVideoMemory({ maxBytes })` gọi một lần theo tier.
5. Queue/cancel:
   - một export active; engine queue full → `EXPORT_BUSY`
   - `AbortController`; `AbortError` → `EXPORT_CANCELLED`; xóa tmp, giữ draft, toast "Export cancelled"
   - background/lock → abort + "Export stopped. Continue when you return."
6. Progress: 0–90 export, 90–95 cover, 95–100 finalize; không fake upload progress.
7. Cover: `MediaPipeline.generateThumbnail` từ **MP4 đã export**, 1080×1920 JPEG quality 85 ≤ 500 KB; retry 1 lần; fail → `COVER_FAILED`, chặn publish.
8. Storage guard: free ≥ 2× estimated + 200 MB; thiếu → `STORAGE_LOW`.
9. Export invariants §10.5: duration ±1 frame, 1080×1920, 30fps, H.264, có audio nếu track volume > 0, file ≤ 100 MB, không còn `.tmp`.
10. Test IDs: `video-export-progress`.

**Verify**

- Unit: composition time mapping; music/voice clamp (dù chưa UI, test pure).
- Device: export 60s ≤ 2× realtime; cancel sạch tmp; cover đúng frame; mở MP4 bằng player ngoài.
- Memory log ở debug; không OOM máy 4 GB.

**Gate:** export silent + cover pass trên iPhone 15 Pro + Pixel 8a + máy 4 GB.

---

### VC1.7 — Post entity + feed video 9:16 (độc lập)

**Mục tiêu:** post mới parse `video`, feed render 9:16 + poster; post cũ vẫn 16:9.

**Chạm file**

```text
TẠO:
  src/entities/post/video.ts
  src/entities/post/__tests__/video-schema.test.ts
SỬA:
  src/entities/post/model.ts
  src/entities/post/schema.ts
  src/entities/post/ui/post-video.tsx
  src/entities/post/ui/post-card.tsx
  src/entities/post/ui/__tests__/post-video.test.tsx
  src/shared/ui/video/video-view.tsx
  src/shared/api/mock-handlers.ts
  src/entities/post/__fixtures__.ts
```

**Việc**

1. `PostVideo = { durationMs, width, height, thumbnailUrl, hasAudio }`; `Post.video?: PostVideo | null`.
2. Giữ `PostMedia` nguyên `{ kind, url }`; không đưa overlay/draft vào entity.
3. Zod: `postVideoSchema` (duration ≥ 0, width/height > 0, URL, boolean); `post.video` `.nullish()`.
4. `PostCard` truyền `aspectRatio = post.video ? w/h : 16/9`, `posterUrl = post.video?.thumbnailUrl`.
5. `PostVideo` thêm props `aspectRatio`, `posterUrl`; `SharedVideoView` thêm `aspectRatio` default 16/9.
6. Mock: video post có `video` metadata; post tạo mới trả `video`; giữ 3 URL test.
7. Compatibility: post cũ thiếu `video` parse OK; render 16/9; không crash.
8. Không đổi testID cũ.

**Verify**

- Unit: parse có/không `video`, aspect ratio, poster fallback.
- Component: post cũ 16/9, post mới 9/16.
- Maestro `video-feed.yaml` vẫn xanh.

**Gate:** feed cũ + mới không regression; không phụ thuộc engine.

---

## 5. Phase 2 — Overlay WYSIWYG

### VC2.1 — Overlay model + pure geometry + asset registry

**Mục tiêu:** model normalized, draw function dùng chung preview/export, asset base64 cho cả hai runtime.

**Chạm file**

```text
TẠO:
  src/features/video-composer/lib/overlay-renderer.ts
  src/features/video-composer/lib/overlay-assets.ts
  src/features/video-composer/lib/overlay-assets.generated.ts
  src/features/video-composer/lib/__tests__/overlay-renderer.test.ts
  scripts/generate-overlay-assets.mjs
  assets/overlay/fonts/*
  assets/overlay/stickers/*
SỬA:
  src/features/video-composer/types.ts
  src/features/video-composer/lib/limits.ts
  package.json                    # script generate assets nếu cần
```

**Việc**

1. Type `OverlayBase/TextOverlay/StickerOverlay/Drawing` đúng §6.2; toạ độ normalized, `x/y` là tâm, `fontSize/width` theo `min(width,height)`.
2. Limits §6.3: 20 text, 20 sticker, 100 strokes, 2.000 points/stroke, 50.000 points, 200 chars, draft JSON 4 MB, undo 50. Vượt → chặn + message.
3. `generate-overlay-assets.mjs` sinh base64 + metadata; commit output. Lý do: asset URI không đảm bảo đọc được trong worklet runtime.
4. Font: Sans (Be Vietnam Pro/Inter), Serif (Lora), Mono (JetBrains Mono) — **verify glyph tiếng Việt**; fallback `Skia.FontMgr.System()`.
5. Sticker: 3 pack × 8 PNG 512×512, nền trong suốt, license CC0/OFL; không remote/GIF.
6. Font/sticker license ghi rõ trong `assets/overlay/LICENSE` (hoặc file tương đương).
7. `drawFrame` đúng thứ tự: black → video → strokes → sticker z → text z. Paragraph cache theo key; sticker decode 1 lần/runtime; không tạo `SkImage`/`Paragraph` mỗi frame.
8. Preview dùng SharedValue + `drawWhenPaused: [overlayRevision]`; export dùng snapshot JSON.
9. Unit test pure geometry: normalized→pixel, hit-test inverse transform, clamp scale 0.2–4.

**Verify**

- `pnpm test -- --ci` phần geometry không cần native.
- Đo bundle size delta; nếu vượt ngân sách, ghi risk + đề xuất native loader phase sau (không đổi schema).

**Gate:** draw function pure, không capture Skia object; export runtime tự decode resource.

---

### VC2.2 — Edit stage + text tool + text sheet + undo/redo + fit

**Mục tiêu:** stage preview + text overlay + gesture + undo/redo + toggle fit.

**Chạm file**

```text
TẠO:
  src/features/video-composer/components/edit-step.tsx
  src/features/video-composer/components/overlay-canvas.tsx
  src/features/video-composer/components/text-editor-sheet.tsx
  src/features/video-composer/hooks/use-overlay-editor.ts
  src/features/video-composer/components/__tests__/edit-step.test.tsx
  src/features/video-composer/hooks/__tests__/use-overlay-editor.test.tsx
SỬA:
  src/features/video-composer/screens/video-composer-runtime.tsx
  src/features/video-composer/lib/overlay-renderer.ts   # render text
  src/features/video-composer/types.ts
  src/shared/ui/icons/icon-map.ts
  src/shared/i18n/locales/{en,vi,es}.json
```

**Việc**

1. Stage full width trừ 24, 9:16, tối đa chiều cao còn lại; dùng `useVideoComposition`; loop; preview audio mix theo composition.
2. Toolbar 5 tool (Text/Sticker/Draw/Audio/Fit), icon + label, selected state, touch ≥ 44.
3. Text:
   - tap Text → thêm layer giữa + mở sheet
   - drag/pinch/rotate; double-tap sửa; selection box + delete; tap ngoài bỏ chọn
4. Text sheet: native form sheet, `TextInput` autoFocus, multiline, max 200 + counter; 3 font, 6 màu, 3 align, background pill on/off, opacity 0.3–1; không font size slider; keyboard avoidance `react-native-keyboard-controller`; Done commit, Cancel revert layer mới.
5. Không render caret/selection trong Skia.
6. Undo/redo 50 bước gồm overlay/trim/fit/audio; không gồm caption.
7. Fit toggle `cover`/`contain`, default `cover`, lưu draft; không pan/zoom tay.
8. Z-order theo thứ tự tạo; drawing luôn dưới.
9. Haptic: layer select light, delete warning; không rung mỗi frame.
10. Test IDs: `video-stage`, `video-tool-*`, `video-undo`, `video-redo`, `video-text-input`, `video-text-done`.

**Verify**

- Component: add/move/scale/rotate text; undo/redo; fit toggle; mock engine hook (không snapshot pixel canvas).
- Device: tiếng Việt + emoji; drag overlay ≥ 50 fps.
- Preview vs export overlay lệch ≤ 1 px sau scale.

**Gate:** overlay WYSIWYG pass.

---

### VC2.3 — Sticker + draw

**Mục tiêu:** sticker pack + vẽ tay static.

**Chạm file**

```text
TẠO:
  src/features/video-composer/components/sticker-sheet.tsx
  src/features/video-composer/components/draw-canvas.tsx
  src/features/video-composer/components/__tests__/sticker-sheet.test.tsx
  src/features/video-composer/components/__tests__/draw-canvas.test.tsx
SỬA:
  src/features/video-composer/components/edit-step.tsx
  src/features/video-composer/lib/overlay-renderer.ts
  src/features/video-composer/types.ts
  src/shared/ui/icons/icon-map.ts
  src/shared/i18n/locales/{en,vi,es}.json
```

**Việc**

1. Sticker sheet 3 pack × 8; chọn → thêm giữa; drag/pinch/rotate như text.
2. Draw mode: canvas nhận touch; toolbar color/width/undo/clear/done; nét trên video, dưới text/sticker; không eraser; undo/clear.
3. Limits: 100 strokes, 2.000 points/stroke, 50.000 tổng; chặn + message khi vượt.
4. Enforce: không layer reorder V1.
5. Test IDs: `video-sticker-sheet`, `video-sticker-<id>`, `video-draw-canvas`, `video-draw-color`, `video-draw-width`, `video-draw-clear`.

**Verify**

- Component: chọn sticker, vẽ, undo/clear, limit.
- Device QA: vẽ mượt, overlay không lệch sau export.

**Gate:** overlay WYSIWYG + limits pass.

---

## 6. Phase 3 — Audio

### VC3.1 — Audio model + music catalog bundled + copy vào draft

**Mục tiêu:** 3 track (original/music/voice), catalog 10 track bundled, copy asset vào draft.

**Chạm file**

```text
TẠO:
  src/features/video-composer/lib/music-catalog.ts
  src/features/video-composer/lib/__tests__/music-catalog.test.ts
  assets/music/*.m4a
  assets/music/LICENSE
SỬA:
  src/features/video-composer/types.ts
  src/features/video-composer/lib/composition.ts
  src/features/video-composer/lib/draft-store.ts
  src/features/video-composer/lib/errors.ts
```

**Việc**

1. Track model §8.1: original volume 0–1 default 1; music default 0.8 (0.5 nếu có voice); voice default 1; chỉ 1 mỗi loại.
2. Catalog §8.2: 10 track `assets/music/*.m4a`, 15–30s, `MUSIC_CATALOG` với `module` require; fake artist/color.
3. Chọn track:
   - `Asset.fromModule(track.module).downloadAsync()`
   - copy vào draft `music.m4a`
   - lưu `{ trackId, name, path, durationMs, volume }`
4. Preview/export dùng file copy trong draft, không đọc bundle trực tiếp.
5. Catalog đổi sau này → draft cũ vẫn dùng file local; file mất → bỏ track + warning.
6. Không search/category/remote/waveform.
7. License: track dev-only; trước production phải thay bằng nhạc license rõ ràng.
8. Composition music items: lặp đến hết duration, tối đa 8 vòng, mỗi item `startTime: 0`, `duration: min(musicDuration, remaining)`.
9. Voice item clamp theo composition duration; bắt đầu 0.

**Verify**

- Unit: catalog id unique, 10 track, duration > 0; loop không vượt duration; voice clamp; draft thiếu file → bỏ + warning.
- Kích thước bundle delta ghi vào PR.

**Gate:** model + copy file pass; chưa cần UI.

---

### VC3.2 — Audio sheet + volume + voice-over recording

**Mục tiêu:** UI chọn nhạc, chỉnh volume, thu voice-over.

**Chạm file**

```text
TẠO:
  src/features/video-composer/components/audio-sheet.tsx
  src/features/video-composer/hooks/use-audio-recorder.ts
  src/features/video-composer/lib/audio-session.ts
  src/features/video-composer/components/__tests__/audio-sheet.test.tsx
SỬA:
  src/features/video-composer/components/edit-step.tsx
  src/features/video-composer/lib/draft-store.ts
  src/shared/i18n/locales/{en,vi,es}.json
```

**Việc**

1. Original volume slider 0–1 default 1; ẩn nếu source không có audio.
2. Music catalog 10 track: artwork màu, title, artist, duration, preview play/pause; chọn → copy + Change/Remove; volume slider.
3. Voice-over:
   - `expo-audio` recording preset high quality, output `.m4a`
   - permission `AudioModule.requestRecordingPermissionsAsync()`
   - countdown 3-2-1; preview video muted khi record
   - max = composition duration; auto-stop; Re-record/Delete; volume default 1; chỉ 1
4. Audio session: vào editor `setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true })`; rời editor restore; **không** background audio mode.
5. Không fade/ducking/waveform. Cảnh báo nếu tổng volume > 1.5.
6. Nếu engine audio fail: ẩn music/voice sau flag `VIDEO_MULTITRACK_AUDIO` (local constant, default bật sau gate).
7. Test IDs: `video-audio-original-volume`, `video-music-list`, `video-music-track-<id>`, `video-music-preview`, `video-music-remove`, `video-voice-record`.

**Verify**

- Component: catalog list, preview, select/change/remove, volume; record permission, re-record.
- Device: tai nghe, loa ngoài, Bluetooth; interruption cuộc gọi.

**Gate:** UI audio hoàn chỉnh; chưa release nếu chưa qua VC3.3.

---

### VC3.3 — Export audio đa track + audio acceptance gate

**Mục tiêu:** MP4 có audio đúng mix; quyết định release audio.

**Chạm file**

```text
SỬA:
  src/features/video-composer/lib/composition.ts
  src/features/video-composer/hooks/use-export.ts
  src/features/video-composer/hooks/__tests__/use-export.test.tsx
  src/features/video-composer/lib/__tests__/composition.test.ts
```

**Việc**

1. Composition items:
   - video: `audio: originalVolume > 0 ? { volume } : false`
   - music items lặp; voice item
2. Export audio options: `audioBitRate: 128_000`, `audioSampleRate: 44_100`, `audioChannelCount: 2`.
3. Không có track volume > 0 → export silent, không set audio options.
4. Output phải có audio track nếu ≥ 1 track volume > 0.
5. Chạy **audio acceptance gate** trên máy thật:
   - clip có tiếng nói + vỗ tay; export; phát loa + tai nghe
   - đo drift tại 0s/30s/60s; ngưỡng < 100 ms
   - original only, music only, voice only, cả ba
   - volume 0/0.5/1; không méo/rè
6. Kết quả:
   - Pass → bật multi-track.
   - Chỉ original pass → tắt music/voice sau `VIDEO_MULTITRACK_AUDIO`; vẫn ship original.
   - Original cũng fail → **no-go** toàn feature video (trừ khi product quyết định lại).

**Verify**

- Device matrix audio; ghi bảng kết quả vào PR.
- Export file có/không audio đúng trạng thái.

**Gate:** audio gate pass/fallback theo spec.

---

## 7. Phase 4 — Publish, drafts, API

### VC4.1 — Upload video + create post + idempotency + error mapping

**Mục tiêu:** contract mobile tự viết (chờ backend), upload MP4 + cover, tạo post không trùng.

**Chạm file**

```text
TẠO:
  src/features/video-composer/api/publish.ts
  src/features/video-composer/api/__tests__/publish.test.ts
  src/shared/media/__tests__/upload-video.test.ts
SỬA:
  src/shared/media/upload.ts            # uploadVideoMedia + UploadedVideo
  src/entities/post/schema.ts           # createVideoPostInputSchema
  src/entities/post/api.ts              # createVideoPostRemote
  src/entities/post/index.ts
  src/entities/post/__tests__/schema.test.ts
  src/shared/api/mock-handlers.ts
  src/shared/api/client.ts              # thêm signal (compose với timeout)
  src/shared/api/errors.ts              # nếu cần code lỗi riêng
```

**Việc**

1. `uploadVideoMedia(asset, metadata, { timeoutMs: 600_000, fetchImpl, signal })`:
   - `POST /uploads?kind=video`, multipart `file` + `durationMs/width/height/mimeType/hasAudio`
   - parse `UploadedVideo` (mediaId, url, kind, durationMs, width, height, mimeType, hasAudio, sizeBytes)
   - **không auto-retry** video; cover dùng `uploadMedia` ảnh timeout 60s; post timeout 30s.
2. `client.RequestOptions.signal` compose với timeout (AbortSignal.any hoặc bridge); nếu không làm, UI phải disable back/close + "Keep app open" — ghi quyết định.
3. `createVideoPostRemote(input, { idempotencyKey, fetchImpl })`:
   - body `{ body, mediaIds: [videoMediaId], video: { durationMs, width, height, coverMediaId, hasAudio } }`
   - header `Idempotency-Key`
   - parse `Post | null`.
4. Schema `createVideoPostInputSchema` đúng §12.2; **không nới** `createPostInputSchema` cũ.
5. Error mapping §11.5: 401 refresh/login; 403 no retry; 413/415/422 no retry; 429 retry sau delay; 5xx retry; NETWORK/TIMEOUT retry; PARSE retry 1.
6. Order upload: **cover trước → video → post**; cover orphan TTL 24h nếu video fail.
7. Mock: response upload video có metadata; tạo post lưu `video` + `thumbnailUrl`; test 200/413/500/network drop.
8. Idempotency: `clientPostId` tạo khi tạo draft; retry không sửa dùng cùng key; user sửa rồi Post lại → key mới + cảnh báo duplicate.
9. Security: không log path/caption/token; Sentry breadcrumb chỉ stage/errorCode/duration bucket/platform/device tier.

**Verify**

- Unit: form fields, response parse, idempotency header, error mapping, no auto-retry video.
- Integration mock: 413 → message; 500 → retry; network drop → giữ draft.
- `pnpm contract:verify` (khi backend chưa có, chỉ chạy test hiện tại; không import generated type video).

**Gate:** E2E mock 200 pass; không upload lại 100 MB khi retry.

---

### VC4.2 — Publish screen

**Mục tiêu:** màn Publish đầy đủ trạng thái export/upload, offline, retry, success.

**Chạm file**

```text
TẠO:
  src/features/video-composer/components/publish-step.tsx
  src/features/video-composer/hooks/use-publish-video.ts
  src/features/video-composer/components/__tests__/publish-step.test.tsx
SỬA:
  src/features/video-composer/screens/video-composer-runtime.tsx
  src/features/video-composer/lib/draft-store.ts
  src/entities/post/cache.ts             # dùng addCreatedPost (đã có)
  src/shared/i18n/locales/{en,vi,es}.json
```

**Việc**

1. Layout: cover 9:16, caption 280, Cover change, duration, size, audio summary, export status/progress.
2. Export state:
   - `not_exported` → Post export → upload
   - `exporting` → progress + Cancel; Post disabled
   - `ready` → upload
   - `stale` → export lại
   - `failed` → error + Retry
3. Offline NetInfo: Post disabled + "Connect to publish"; draft vẫn mở.
4. Giữ màn sáng `expo-keep-awake` khi export/upload.
5. App background/lock → abort, giữ draft, "Continue when you return"; không giả vờ chạy nền.
6. Success: `addCreatedPost`, xóa draft + file, đóng modal, toast "Posted".
7. Lỗi: giữ screen, message + Retry; draft đã auto-save.
8. Stale = `draft.updatedAt > export.createdAt`; Edit sau `export_ready` mark stale.
9. Test IDs: `video-publish-caption`, `video-publish-button`, `video-export-progress`, `video-cover-change`.

**Verify**

- Component: offline, export states, retry, cancel.
- Device: kill app giữa upload → draft còn, resume đúng.
- E2E mock full flow: create menu → video → trim → text → export stub → publish → feed.

**Gate:** publish happy path + retry idempotent trên mock.

---

### VC4.3 — Drafts screen + limits + cleanup + delete all

**Mục tiêu:** danh sách draft, resume, xóa, giới hạn 20, dọn rác.

**Chạm file**

```text
TẠO:
  src/features/video-composer/screens/video-drafts-screen.tsx
  src/app/(shared)/video-drafts.tsx
  src/features/video-composer/lib/cleanup.ts
  src/features/video-composer/components/__tests__/video-drafts.test.tsx
  src/features/video-composer/lib/__tests__/cleanup.test.ts
SỬA:
  src/app/(shared)/_layout.tsx
  src/features/video-composer/lib/draft-store.ts
  src/features/video-composer/screens/video-composer-screen.tsx
  src/shared/i18n/locales/{en,vi,es}.json
```

**Việc**

1. Native header "Drafts"; row: cover 48×64, duration, updated relative, caption 1 dòng, status (`Draft`, `Ready`, `Export needed`).
2. Tap → `/video-composer?draftId=...`; Delete confirm xóa index → JSON → files → export (idempotent).
3. Empty state "No video drafts" + "Create video".
4. Max 20: đủ thì chặn tạo mới + sheet chọn draft xóa; **không tự xóa**.
5. Resume §9.4:
   - schema invalid/version tương lai → "Update app", không xóa
   - source missing → "Media missing" + cho xóa
   - export missing → `not_exported`
   - export cũ hơn draft → `stale`
   - voice/music missing → bỏ + warning
   - resume `lastStep`; publish thiếu export → về edit; không auto export lại
6. Cleanup mỗi app start tối đa 1 lần/ngày:
   - xóa `.tmp.mp4`, `.tmp.jpg` sót
   - xóa file draft không có index & > 24h
   - xóa export không tham chiếu & > 7 ngày
   - **không** xóa draft/source user
   - nếu tổng export > 2 GB: xóa export > 7 ngày (trừ draft đang mở)
7. "Delete all my drafts" trong Drafts (confirm); không tự xóa khi logout.
8. Exclude draft khỏi iCloud/Android backup nếu làm được; nếu không, ghi risk.
9. Test IDs: `video-drafts-screen`, `video-draft-row-<id>`.

**Verify**

- Component: empty, list, missing media, delete.
- E2E kill/resume: sau source copy, sau overlay, sau export.
- Unit: cleanup không xóa dữ liệu còn tham chiếu.

**Gate:** resume + delete + max 20 pass trên máy thật.

---

### VC4.4 — Contract sync khi backend chốt

**Mục tiêu:** thay handwritten contract bằng generated, không sửa tay.

**Chạm file**

```text
SỬA (theo output codegen):
  src/entities/post/*              # chỉ dùng type generated khi đã sync
  src/shared/media/upload.ts
TẠO/CHỈNH:
  openapi/openapi.json             # qua pnpm contract:sync, KHÔNG sửa tay
```

**Việc**

1. Khi backend merge: `pnpm contract:sync` → `pnpm contract:verify` → `pnpm codegen`.
2. Đối chiếu response thật: `POST /uploads?kind=video`, `POST /posts` (`video`, `thumbnailUrl`), `Idempotency-Key`, Range.
3. Nếu backend khác proposal: ghi vào §12, cập nhật spec/PR docs; không làm feature chạy nửa vời.

**Verify**

- `pnpm contract:verify` xanh; E2E mock vẫn xanh; device QA backend thật.

**Gate:** contract xác nhận + mock khớp backend.

---

## 8. Phase 5 — Hardening, rollout

### VC5.1 — Accessibility + i18n + motion/haptics

**Chạm file**

```text
SỬA:
  src/features/video-composer/**/*.tsx
  src/shared/i18n/locales/{en,vi,es}.json
  src/shared/lib/haptics.ts (nếu thiếu hàm)
  src/shared/ui/icons/icon-map.ts
```

**Việc**

1. Canvas Skia không accessible → bổ sung:
   - Stage label "Video preview, 37 seconds, 3 overlays"
   - layer list trong Text/Sticker tool + delete
   - mỗi control có label/role/state
   - trim handles `accessibilityRole="adjustable"` + tăng/giảm 100 ms
   - volume sliders adjustable + %
   - record button label + elapsed
   - progress `accessibilityValue` + announce
2. Touch target ≥ 44×44; contrast chrome trắng trên đen; không dùng màu làm tín hiệu duy nhất.
3. Dynamic Type: native labels scale; text canvas normalized, không scale OS.
4. Reduce motion: không autoplay preview khi mở; transition opacity; test bật/tắt.
5. Haptic đúng §15.3 qua `shared/lib/haptics`; không gọi expo-haptics trực tiếp; không rung mỗi frame.
6. i18n: mọi string qua `t()`; key en/vi/es; format duration theo locale.
7. VoiceOver/TalkBack đi hết flow chính; ghi kết quả device QA.

**Gate:** a11y pass + không hardcode string.

---

### VC5.2 — Performance, memory, React Compiler, binary size

**Chạm file**

```text
SỬA (nếu cần):
  src/features/video-composer/hooks/use-video-engine.ts
  src/features/video-composer/**/*.tsx        # "use no memo" nếu compiler phá worklet
  src/features/video-composer/lib/composition.ts
```

**Việc**

1. Budget tier §14.1; `configureVideoMemory` idempotent; preview `maxLongSide` 1280/960; export decode 1920.
2. Kiểm tra `lazyDecoders`, `yuv`, 10 thumbnail 180px, preload asset 1 lần/runtime, paragraph cache, SharedValue thay setState mỗi frame.
3. React Compiler bật: test export/preview trên **production build**; nếu closure editor memoize sai → `"use no memo"` đầu file component; **không tắt compiler toàn app**.
4. Gate §14.2:
   - preview ≥ 30fps; drag ≥ 50fps
   - export 60s ≤ 2× realtime
   - không OOM máy 4 GB
   - tracked memory ≤ budget
   - cold start +≤ 200ms
   - 4K source downscale không crash
   - binary size delta ghi release note; nếu > 60 MB xem lại asset strategy
5. So sánh file size upload thực tế ≤ 100 MB.

**Gate:** toàn bộ performance gate pass trên device matrix.

---

### VC5.3 — Analytics audit + security/logging + flags/rollout

**Chạm file**

```text
SỬA:
  src/shared/analytics/events.ts
  src/features/video-composer/analytics.ts (nếu tách)
  src/shared/config/feature-flags.ts
  src/shared/observability/logger.ts        # nếu cần redact path/media URL
```

**Việc**

1. Đủ event §17 với props bucket đúng: `video_composer_opened`, `video_source_selected`, `video_trim_committed`, `video_overlay_added`, `video_music_selected`, `video_export_started/succeeded/failed/cancelled`, `video_publish_started/succeeded/failed`, `video_draft_saved/resumed`, `video_engine_unavailable`.
2. Không gửi text/caption/path/userId đầy đủ; bucket duration/size đúng spec.
3. Security:
   - draft/video local trong sandbox; không upload trước Post
   - không log file path, caption, media URL có token
   - token chỉ `expo-secure-store`; không vào FormData/log
   - HTTPS; không tắt ATS/cleartext
   - "Delete all my drafts" đã có
4. Feature flags:
   - `video-upload` làm kill switch local (production default **false**; rollout bật theo phase)
   - `isVideoEngineAvailable()` binary gate
   - `VIDEO_MULTITRACK_AUDIO` sau audio gate
   - Kill switch: ẩn Video/Drafts trong Create menu nếu crash rate tăng; composer photo/text vẫn dùng.
5. Rollout nội bộ trước; production chỉ sau audio/cover/publish pass.
6. Ghi release note: binary size delta, dependency versions, known issues.

**Gate:** analytics + log redaction + kill switch pass review.

---

### VC5.4 — E2E Maestro + device matrix + xóa spike

**Chạm file**

```text
TẠO:
  e2e/flows/video-composer.yaml
  e2e/flows/video-drafts.yaml
  e2e/flows/video-permissions.yaml
SỬA:
  e2e/flows/composer.yaml
  e2e/flows/composer-steps.yaml
  e2e/flows/video-feed.yaml
XÓA:
  src/app/(shared)/video-spike.tsx
  src/features/video-composer/spike/*
  đăng ký route spike trong `(shared)/_layout.tsx`
```

**Việc**

1. E2E mock `EXPO_PUBLIC_API_MOCK=true`: Create → Video → fixture → trim → text → export stub → publish → feed.
2. Upload fake: 200, 413, 500, network drop.
3. Draft kill/resume sau source copy/overlay/export.
4. Permission denial matrix.
5. Engine unavailable: mock native module absent; app opens; Create menu fallback.
6. Maestro selectors dùng testID ở Phụ lục B spec.
7. Chạy device matrix §18.4 + manual acceptance §18.5 (12 mục).
8. Xóa route spike dev-only.
9. `pnpm test -- --ci`, `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm check:tokens`, `pnpm contract:verify`.

**Gate:** full acceptance §18.6; Definition of Done.

---

## 9. Checklist cross-cutting (áp dụng trong từng PR tương ứng)

| Mục | PR chịu trách nhiệm | Ghi chú |
|---|---|---|
| Route mỏng, boundary | tất cả | `pnpm lint:boundaries` mỗi PR |
| i18n key en/vi/es | mỗi PR UI | không hardcode string |
| Analytics event của action | PR tạo action | audit lại VC5.3 |
| Không log PII/path | VC4.1 + VC5.3 | logger redaction |
| TestID đúng Phụ lục B | mỗi PR UI | Maestro dùng lại |
| Haptics qua helper | VC2.2/2.3/3.2/5.1 | không gọi trực tiếp |
| Reduce motion | VC5.1 | điều kiện xong, không nice-to-have |
| Không đổi testID cũ | VC1.2/1.7 | nếu buộc đổi, sửa Maestro cùng PR |
| Contract không sửa tay | VC4.1/4.4 | codegen + verify |
| Native rebuild note | VC0.2, VC1.4 (expo-camera) | JS thường ngày vẫn `expo start` |

---

## 10. Test và device matrix

### 10.1 Lệnh verify chung

```bash
pnpm typecheck
pnpm lint
pnpm lint:boundaries
pnpm check:tokens
pnpm test -- --ci
pnpm contract:verify        # PR contract/schema
```

### 10.2 Unit / component / E2E

- Unit: composition, music-catalog, overlay geometry, draft schema/store, publish API, feed schema.
- Component: create menu, capture, trim, edit, audio, publish, drafts (mock engine hook; **không** snapshot pixel canvas).
- E2E mock: full flow; upload errors; kill/resume; permission matrix; engine unavailable.

### 10.3 Device matrix (tối thiểu)

| Thiết bị | Mục đích |
|---|---|
| iPhone 15 Pro | High tier, ProMotion, H.264/HEVC, HDR reject |
| iPhone 12/13 (iOS 16.4+) | Mid tier, 4 GB RAM, iOS min |
| Pixel 8a | High tier, Vulkan, 4K |
| Pixel 4a/6a (Android 11–14) | Mid/low, API 28–30 |
| Samsung mid-range | Vendor codec/rotation |
| Máy 4 GB RAM | OOM gate |

### 10.4 Manual acceptance (tóm tắt từ spec §18.5)

Quay 60s; 4K ngang trim 37s fit cover/contain; text tiếng Việt + emoji + sticker + vẽ + undo 20 lần; original + music + voice drift < 100 ms; export 1080×1920 30fps H.264 audio đúng; cover đúng frame; feed 9:16 poster không nháy; kill/resume; cancel export sạch tmp; publish offline/online/retry; dev client cũ fallback; VoiceOver/TalkBack; reduce motion + Dynamic Type.

---

## 11. Risks và gate tóm tắt

| Risk | Gate / mitigation |
|---|---|
| Beta engine lỗi production | VC0.3 go/no-go, pin version, feature flag, device matrix |
| Audio chưa qualify | VC3.3 gate; fallback original-only; no-go nếu original fail |
| OOM máy 4 GB | VC0.3 + VC1.6 + VC5.2 budget tier |
| Skia patch/pnpm store | VC0.1 patch + hash verify; không postinstall ghi node_modules |
| Native build Dawn/Node | VC0.2 rebuild; Node trong PATH; ghi hướng dẫn |
| React Compiler phá worklet | VC5.2 production build + `"use no memo"` cục bộ |
| Font/sticker/music license | VC2.1 + VC3.1 license; music dev-only thay trước release |
| Upload 100 MB timeout/proxy | VC4.1 timeout 10m; backend requirement; retry manual |
| Duplicate post | Idempotency-Key; VC4.1/4.4 backend confirm |
| Feed cũ 16:9 | VC1.7 default aspect ratio; compatibility tests |
| API backend chưa sẵn sàng | Handwritten contract + mock; VC4.4 sync; không hand-edit OpenAPI |

---

## 12. Quyết định / khác biệt phát sinh (ghi trong PR, không sửa spec)

| # | Ngày | Quyết định | Lý do |
|---|---|---|---|
| 1 | 2026-11-09 | VC1.6 transport gọi `buildComposition` với `SILENT_AUDIO` (video item `audio: false`, không music/voice). `buildComposition` vẫn hỗ trợ original/music/voice theo §10.1; VC3.3 bật audio sau gate. | Phase 1 là "export silent" (§18 rollout / bảng PR); tránh ship audio chưa qualify. |
| 2 | 2026-11-09 | VC4.2 "Change cover" quay về Trim để dùng cover sheet sẵn có (không nhân đôi sheet ở Publish); draft thành `stale` và lần Post kế tiếp export lại. | Tránh hai nguồn chọn cover lệch nhau; Trim đã có 10 frame + mapping composition. |
| 3 | 2026-11-09 | Publish thành công: `addCreatedPost` → xóa draft → đóng modal ngay; không có toast vì kernel chưa có toast primitive trong `@/shared/ui`. | Không thêm surface UI ngoài spec; feed/detail cập nhật nhờ canonical cache. |
| 4 | 2026-11-09 | `client.RequestOptions.signal` compose với `timeoutMs`; abort của caller map `ABORTED` (không nhầm với `TIMEOUT`). | Cần abort upload khi app background nhưng vẫn giữ timeout 10 phút cho upload. |
| 5 | 2026-11-09 | VC4.4 chưa làm: giữ handwritten contract + mock. | Backend chưa chốt OpenAPI; `pnpm contract:sync` sẽ ghi đè ngoài phạm vi code. |
| 6 | 2026-11-09 | Ở capture khi đã đủ 20 draft, composer hiện banner `DRAFT_LIMIT_REACHED`; người dùng mở Drafts từ Create menu để xóa (chưa có sheet chọn draft lồng trong capture). | Tránh một sheet chọn draft thứ hai trong luồng camera; `createDraft` đã chặn cứng ở 20. |
| 7 | 2026-11-09 | Cleanup xóa mọi export không được index tham chiếu và cũ hơn 7 ngày; không prune thêm theo ngưỡng tổng 2 GB. | Bảo toàn export của draft còn tồn tại; ngưỡng 2 GB chỉ là biện pháp bổ sung, không bắt buộc để đúng §9.6. |

Khi code buộc khác spec:
1. Ghi vào bảng này.
2. Mở PR docs riêng cập nhật `docs/spec/video-composer.md`.
3. Không đổi hành vi user-facing trong PR feature mà không có spec update.

---

## 13. Open questions cần backend xác nhận (chặn release, không chặn code)

1. Multipart tối đa 100 MB + proxy timeout ≥ 10 phút.
2. Video URL hỗ trợ HTTP Range + `Content-Type: video/mp4`.
3. `POST /posts` hỗ trợ `Idempotency-Key` lưu ≥ 24h.
4. Server không transcode V1; lưu nguyên MP4.
5. Server dọn orphan upload sau 24h.
6. Cover upload trả `thumbnailUrl` stable.
7. Nếu backend khác proposal: cập nhật contract trước khi bật `video-upload` production.

---

## 14. Definition of Done

- [ ] Spec v1.1 vẫn là nguồn sự thật; mọi khác biệt ghi §12.
- [ ] Dependency/patch/native build xanh iOS + Android.
- [ ] VC0.3 engine gate pass (preview/export silent/memory).
- [ ] VC3.3 audio gate pass (hoặc fallback original-only theo spec).
- [ ] Unit/component/E2E xanh.
- [ ] Device matrix pass.
- [ ] API contract backend xác nhận; mock khớp.
- [ ] Không regression composer photo/text, outbox, feed cũ, web shell.
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm check:tokens`, `pnpm test -- --ci`, `pnpm contract:verify` xanh.
- [ ] Kill switch `video-upload` + fallback engine hoạt động.
- [ ] Release note: binary size, dependency versions, known issues.

---

## 15. Bảng PR tóm tắt

| ID | PR | Kết quả | Phụ thuộc | Rebuild native |
|---|---|---|---|---|
| VC0.1 | Deps + Skia patch + verify | Engine sẵn sàng, patch CI-guard | — | Không |
| VC0.2 | Native config + MediaPipeline v2 | Build dev client mới, metadata/thumbnail native | VC0.1 | **Có** |
| VC0.3 | Engine spike | GO/NO-GO preview + export silent | VC0.2 | Không (dùng binary mới) |
| VC1.1 | Capability gate + shell + route | `/video-composer` an toàn, fallback | VC0.2, VC0.3 | Không |
| VC1.2 | Create menu + entry | Create tab có menu, composer cũ giữ nguyên | VC1.1 | Không |
| VC1.3 | Draft repository | Draft atomic + index | VC0.1, VC1.1 | Không |
| VC1.4 | Capture + library + validate | Source vào draft, metadata hợp lệ | VC1.3 | Không |
| VC1.5 | Trim + thumbnail + cover point | Trim 100ms, preview, cover time | VC1.4 | Không |
| VC1.6 | Composition + export silent + cover | MP4 silent + JPEG cover | VC1.5 | Không |
| VC1.7 | Post entity + feed 9:16 | Post mới parse/feed đúng, cũ 16:9 | — (song song) | Không |
| VC2.1 | Overlay model + assets | Draw function chung + geometry | VC1.6 | Không |
| VC2.2 | Edit stage + text + undo/fit | Text overlay WYSIWYG | VC2.1 | Không |
| VC2.3 | Sticker + draw | Sticker pack + vẽ tay | VC2.2 | Không |
| VC3.1 | Audio model + catalog | Catalog 10 track + copy draft | VC1.6 | Không |
| VC3.2 | Audio sheet + voice-over | UI audio + thu voice | VC3.1 | Không |
| VC3.3 | Export audio + audio gate | MP4 có audio hoặc fallback | VC3.2 | Không |
| VC4.1 | Upload/publish API + idempotency | Video/cover upload + post, lỗi map | VC1.6, VC1.7, VC3.3 | Không |
| VC4.2 | Publish screen | Flow publish đầy đủ | VC4.1 | Không |
| VC4.3 | Drafts screen + cleanup | Resume/xóa/limit/cleanup | VC4.2 | Không |
| VC4.4 | Contract sync | Generated contract thay handwritten | Backend + VC4.1 | Không |
| VC5.1 | A11y + i18n + motion | Flow accessible | Toàn bộ UI | Không |
| VC5.2 | Perf + memory + compiler | Gate hiệu năng production | Toàn bộ | Không |
| VC5.3 | Analytics/security/flags | Rollout an toàn | Toàn bộ | Không |
| VC5.4 | E2E + device + cleanup spike | Acceptance cuối | Toàn bộ | Không |

**Tổng: 23 PR.** Thứ tự bắt buộc: `VC0.1 → VC0.2 → VC0.3`; sau đó có thể song song `VC1.7` với nhánh `VC1.2 → VC1.3 → VC1.4 → VC1.5 → VC1.6`; sau VC1.6 mới mở overlay/audio/publish.
