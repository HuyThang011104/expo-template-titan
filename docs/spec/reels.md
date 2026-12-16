# Reels Spec — Titan

> **Short vertical video feed kiểu TikTok / FB Reels / YT Shorts**
>
> Spec này là nguồn sự thật cho Reels viewer. Code là nguồn sự thật về hành vi;
> tài liệu này chốt phạm vi, quyết định kỹ thuật, contract với backend và tiêu
> chí nghiệm thu. Kế hoạch thi công nằm ở `schedule/`, không nằm trong thư mục này.

| Trường      | Giá trị                                                                                                                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Trạng thái  | **Draft v0.1 — chờ duyệt; contract backend là đề xuất, chưa land**                                                                                                                         |
| Ngày        | 2026-12-15                                                                                                                                                                                 |
| Phạm vi     | Reels viewer fullscreen: pager dọc, 1 active, tap/double-tap/long-press x2, seek kéo, portrait + landscape, overlay engagement, view-count, moderation                                      |
| Liên quan   | `docs/design-system.md`, `docs/feel-spec.md`, `AGENTS.md`, `schedule/video-feed-playback-plan.md`, `docs/spec/video-composer.md`, `src/features/reels/`, `src/entities/post/`, `src/shared/media/`, `src/shared/ui/video/` |
| Nền tảng    | Expo SDK 57, RN 0.86.3, React 19.2.3, New Architecture, dev build, iOS 16.4+, Android API 28+                                                                                               |
| Không hỗ trợ| Web, Expo Go, simulator/emulator là môi trường nghiệm thu                                                                                                                                  |

> **Nguồn contract hiện tại:** `openapi/openapi.json` **chưa có** endpoint reels.
> Mọi endpoint `/api/feed/reels` và `POST /posts/:id/view` trong spec này là
> **đề xuất**. Khi backend chốt: cập nhật OpenAPI → `pnpm contract:sync` →
> `pnpm contract:verify` → `pnpm codegen`; không sửa tay file vendored.
> Không tự bịa response shape ngoài envelope `{ success, data, ... }` + prefix `/api`.

Docs SDK chuẩn (đọc trước khi đụng player/pager/orientation):
`https://docs.expo.dev/versions/v57.0.0/` → `sdk/video` (`useVideoPlayer` +
`VideoView` + `useEvent`), `sdk/view-pager` (`react-native-pager-view`),
`sdk/screen-orientation` (`expo-screen-orientation`).

---

## 0. Quyết định đã chốt

| #   | Quyết định                | Giá trị                                                                 | Hệ quả                                                                                                  |
| --- | ------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| D1  | Loại nội dung             | **Reels = `Post` có đúng 1 media video `READY`**                        | Không định nghĩa `Reel` type mới. Feature không định nghĩa Post/User riêng. Tái dùng entity `Post`      |
| D2  | Nguồn feed                | **Endpoint reels riêng**: đề xuất `GET /api/feed/reels` cursor-based    | Server lọc READY-only. Client không lọc `home-main` để dựng reels. Chưa có endpoint thì chưa ship       |
| D3  | Pager                     | **`react-native-pager-view` vertical** (`8.0.2` đã có trong repo)        | Không dùng `FlashList` cho reels. 1 page = 1 video fullscreen                                           |
| D4  | Active policy             | **Đúng 1 active** tại `activeIndex`; preload `active ±1`, xa hơn poster-only | Tối đa 3 `SharedVideoView` mounted. Copy triết lý `pickActiveVideoId` sang `activeIndex`            |
| D5  | Khung hình                | Portrait **9:16 full-bleed**; landscape **16:9 `contain`** letterbox     | Portrait `contentFit="cover"`, landscape `contentFit="contain"`. Không crop mặt khi xoay                |
| D6  | Xoay màn hình             | **v1 hỗ trợ portrait + landscape** (theo yêu cầu product)               | App đang `orientation: portrait` → phải mở `expo-screen-orientation` per-screen. Cost QA x2             |
| D7  | Gesture v1                | Tap play/pause; double-tap trái/phải tua ∓5s + tim; **long-press x2**; swipe dọc đổi video; seek kéo được | Cần state machine phân giải tap/double/long-press, không để xung đột                                   |
| D8  | Tốc độ                    | Long-press giữ → `playbackRate = 2`, nhả ra → về 1, hiện badge `2x` + haptics | `expo-video` hỗ trợ `playbackRate 0–16`. Không đổi mute, không persist tốc độ                          |
| D9  | Seek                      | Progress bar **kéo được** (scrub) + `currentTime/duration`              | `seekBy()` / `currentTime` + `timeUpdateEventInterval`. HLS seek có thể lệch, cần debounce              |
| D10 | Tiếng                     | Autoplay muted, tap loa unmute toàn app                                 | Reuse `MuteProvider` global. Reels + feed + detail cùng một nguồn sự thật                               |
| D11 | Engagement                | Like (single + double-tap) / comment bottom-sheet / share / save / follow | Reuse canonical `likePost(qc)`, `entities/comment`, `SaveButton`, `hrefs`. Không làm comment riêng     |
| D12 | An toàn                   | Report / block / mute / hide + blur 18+                                 | Reuse `entities/block,mute,saved`. Entry trong reels overlay `...`                                      |
| D13 | View-count                | Beacon khi active >2s + visible, đề xuất `POST /posts/:id/view`         | Không đếm bằng viewability thô. Thiếu backend thì ẩn số, không fake                                     |
| D14 | Sáng tạo                  | Composer coi như xong → Reels chỉ có entry mở `/video-composer`         | Publish xong `addCreatedPost` + prepend vào reels feed page 0                                          |
| D15 | Playback cơ bản           | HLS qua `playbackUrl`, `contentType="hls"`, `useCaching=false`, `loop=true` | Giống `video-composer.md` D28. Không MP4/Range, không cache HLS trên iOS                              |
| D16 | Trạng thái media          | Chỉ `READY + playbackUrl` mới vào reels pager                           | `PENDING/PROCESSING/FAILED/displayUrl=null` không vào list. Owner xem status ở profile/composer        |
| D17 | Signed URL                | Hết hạn giữa chừng → `refreshPostVideo` (invalidate + fetch), không tự nối token | Reuse `cache.ts:36-59` + timer VF6. Skew 5 phút                                                        |
| D18 | Boundary                  | `app` re-export; `features/reels` → `entities/post` + `shared`; cấm import `features/feed/*` | CI `lint:boundaries` chặn. `setQueryData` chỉ trong `entities/post/cache.ts`                     |
| D19 | Native/OTA                | Pager + orientation là native change → **rebuild dev-client cả team**; JS ship OTA | `runtimeVersion: fingerprint`. Không ship reels bằng EAS Update nếu chưa rebuild                     |
| D20 | Non-goals v1              | Không PiP/phát nền, không chọn chất lượng thủ công, không captions, không duet/template/use-sound | Trừ khi backend xác nhận multi-rendition HLS thì mở lại D20 sau                                       |

### 0.1 Ràng buộc dependency chính xác

| Package                     | Version    | Ghi chú                                                              |
| --------------------------- | ---------- | -------------------------------------------------------------------- |
| `expo-video`                | `~57.0.4`  | `useVideoPlayer` + `VideoView` + `useEvent`; `playbackRate`, `seekBy`, `timeUpdateEventInterval` |
| `react-native-pager-view`   | `8.0.2`    | Pager dọc reels; đã có trong `package.json`, chưa dùng               |
| `expo-screen-orientation`   | SDK 57 compatible (thêm mới) | Mở landscape per-screen cho reels; portrait lock toàn app giữ nguyên |
| `expo-image`                | `~57.0.5`  | Poster `thumbnailUrl`, `memory-disk`, `transition 200`                |
| `expo-haptics`              | `~57.0.3`  | Tap / double-tap / long-press x2; gọi qua `shared` nếu có util, không import trực tiếp ở entity |
| `expo-keep-awake`           | `~57.0.2`  | Giữ sáng khi xem liên tục (tuỳ chọn, không bật mặc định)              |
| `expo-audio`                | `~57.0.5`  | Audio session / ducking cuộc gọi; không background audio mode         |

> Không thêm `zustand`, không thêm UI kit, không dùng `react-native-video`.
> Mute/state theo mẫu `createContext` (`SessionProvider` / `MuteProvider`).

### 0.2 Contract đề xuất (chưa final)

1. **Feed reels**: `GET /api/feed/reels?cursor=` → `{ items: PostResponseDto[], nextCursor }`.
   Server chỉ trả single-video `READY`. Shape item = `PostResponseDto` hiện tại
   (đã có `media[]` + `actorId`), không thêm wrapper mới.
2. **Duration (cần backend bổ sung)**: `PostMedia` hiện không có `duration`.
   Đề xuất thêm `durationMs` để hiện progress + double-tap ±5s. Client fallback:
   thiếu thì ẩn label, progress vẫn chạy theo `player.duration`.
3. **View beacon (đề xuất)**: `POST /posts/:id/view { durationMs }` → `{ ok: true }`.
   Debounce client, không gọi quá 1 lần / post / session view.
4. **Like/comment/share/save/follow/report/block/mute**: reuse endpoint post hiện tại.
5. **Envelope + rate-limit + signed URL TTL**: theo `video-composer.md` §0.2
   (envelope `{ success, data }`, ảnh 15p, video 6h, 429 + `retryAfterSeconds`).

---

## 1. Mục tiêu và non-goals

### 1.1 Mục tiêu

1. Vuốt dọc fullscreen, đúng 1 video phát tại một thời điểm, chuyển page <150ms cảm nhận.
2. Tap / double-tap / long-press x2 / seek không xung đột nhau, có haptics + badge rõ.
3. Portrait + landscape đều xem được, không crop mặt khi xoay, overlay tự relayout.
4. Like/comment/share/save/follow đồng bộ với feed/detail/profile qua canonical cache.
5. Signed URL hết hạn tự refresh, lỗi mạng có Retry thủ công, không auto-loop.
6. Đủ moderation tối thiểu để ship store: report/block/mute/hide + 18+ blur.
7. Không vỡ boundary, không vỡ EAS Update fingerprint, verify xanh
   `typecheck/lint/test/boundaries/tokens`.

### 1.2 Non-goals v1

- Story 24h, PiP, phát nền/lock-screen, AirPlay.
- Chọn chất lượng thủ công (Auto/720p/1080p), trừ khi backend có multi-rendition.
- Captions/subtitle track, lyric, auto-caption.
- Duet, stitch, template, use-sound, remix.
- Cloud draft/sync cho reels (draft đã có trong composer spec).
- Web support, tablet layout riêng, Expo Go.
- Server-side editing/transcode phía client (Stream đảm nhiệm ABR).

---

## 2. Thuật ngữ

| Thuật ngữ      | Nghĩa                                                                 |
| -------------- | --------------------------------------------------------------------- |
| Pager          | `PagerView` dọc, 1 page = 1 reels item fullscreen                     |
| activeIndex    | Index page đang chọn (`onPageSelected`), duy nhất được `shouldPlay`   |
| near-viewport  | `activeIndex ±1`, được mount player để preload; xa hơn poster-only    |
| Poster-only    | Chỉ render `expo-image thumbnailUrl` + badge play, không mount player |
| x2             | Long-press giữ → `playbackRate=2`, nhả → về 1                         |
| Overlay        | Right-rail + bottom info + progress phủ trên video                    |
| Beacon         | View-count request khi đủ điều kiện hiển thị                          |

---

## 3. Hành trình người dùng

### 3.1 Entry

```
NativeTabs (Home / Reels / Inbox / Profile)
  -> Tab Reels -> / (app)/(reels)/index (thin re-export)
  -> ReelsScreen
  -> FAB camera trong Reels -> /video-composer (capture/library)
  -> Publish xong -> quay về Reels, prepend item mới
```

- Tab Reels tồn tại sẵn để giữ `NativeTabs` static; v1 thay placeholder bằng pager thật.
- Nếu reels feed rỗng/lỗi: `EmptyState` / `ErrorState` + Retry, giống `HomeFeedScreen`.
- Nếu endpoint reels chưa có (backend chưa land): giữ placeholder, không fake bằng `home-main`.

### 3.2 Flow xem chính

```
Vào tab -> page 0 autoplay muted -> vuốt lên/xuống
  -> tap: pause/play
  -> double-tap: tim + (trái/phải: tua ∓5s)
  -> long-press giữ: x2 + badge, nhả: về 1x
  -> kéo progress: seek
  -> xoay máy: relayout portrait <-> landscape
  -> right-rail: like/comment/share/save/mute
  -> bottom: avatar/follow/caption/hashtag/music
  -> ...: report/block/mute/hide
```

### 3.3 State machine pager

```
idle
  -> loading_first_page (skeleton fullscreen)
  -> ready (activeIndex=0, shouldPlay)
  -> paging (onPageSelected -> pause cũ, play mới)
  -> portrait <-> landscape (relayout, giữ currentTime)
  -> background/blur -> paused_all
  -> foreground/focus -> resume_active
  -> expired_mid_watch -> refreshing (giữ frame) -> resumed
  -> error -> retry_manual
```

- `userPaused` per-item; đổi page hoặc quay lại active thì clear.
- `playbackRate` luôn reset về 1 khi đổi page, pause, background, error.
- `currentTime` giữ trong memory khi xoay/quay lại item trong session; không persist disk.

---

## 4. Navigation và màn hình

### 4.1 Routes (giữ thin)

| Route              | File                                          | Ghi chú                              |
| ------------------ | --------------------------------------------- | ------------------------------------ |
| `/(app)/(reels)`   | `src/app/(app)/(reels)/_layout.tsx`           | `Stack` trong tab, header `Reels`    |
| `/(app)/(reels)`   | `src/app/(app)/(reels)/index.tsx`             | Re-export `ReelsScreen`, không logic |
| `/post/[id]`       | `src/app/(shared)/post/[id].tsx` (có sẵn)     | Mở detail từ reels khi cần           |
| `/video-composer`  | `src/app/(modals)/video-composer.tsx` (có sẵn)| Entry quay/đăng từ reels             |

Route file chỉ glue. Components, hooks, API, domain type nằm ở feature/entity/shared.

### 4.2 Màn hình

```
ReelsScreen
  -> ReelsPager (PagerView vertical)
      -> ReelsPage x N
          -> ReelsVideo (PostVideo layout="fullscreen")
          -> ReelsOverlay (right-rail + bottom + progress)
          -> ReelsMoreSheet (... report/block/mute/hide)
  -> ReelsCommentSheet (reuse comment feature)
  -> Empty/Error/Skeleton states
```

- Header native `Reels` + nút camera; ẩn tab bar khi mở comment sheet toàn màn (theo `shouldShowTabBar` hiện tại).
- `useFocusEffect` blur + `AppState background` → pause active; foreground → resume nếu `!userPaused`.

---

## 5. Playback, pager, orientation, gesture

### 5.1 Pager + player lifecycle (SDK 57)

- Dùng `react-native-pager-view`: `orientation="vertical"`, `initialPage=0`,
  `onPageSelected e.nativeEvent.position -> setActiveIndex`.
- Chỉ `activeIndex` có `shouldPlay=true`. `activeIndex ±1` mount `SharedVideoView`
  (preload buffer); còn lại render poster `expo-image`.
- Một `useVideoPlayer` mỗi mount; không share instance giữa các `VideoView`
  (docs cấm; Android cùng player trên 2 view không chạy).
- Preload nâng cao (docs `expo-video` cho phép): tạo player với source next-item
  trước khi vào view để fill buffer; không giữ quá 3 player cùng lúc.
- `VideoView` props reels: `nativeControls={false}`, `contentFit` theo orientation,
  `surfaceType="textureView"` (tránh bug overlap `cover` trên Android),
  `onFirstFrameRender` để ẩn poster.
- `player.loop=true`, `player.muted` theo `MuteProvider`, `player.play()/pause()`
  theo `shouldPlay`. `timeUpdateEventInterval=0.5` khi hiện progress, `0` khi ẩn.

### 5.2 Layout portrait / landscape

| Mode      | Video              | Overlay                                                              |
| --------- | ------------------ | -------------------------------------------------------------------- |
| Portrait  | 9:16 full-bleed, `cover` | Right-rail dọc phải, bottom caption, progress bottom                |
| Landscape | 16:9 `contain`, letterbox đen, giữ `currentTime` | Right-rail gọn / bottom-bar ngang, không che mặt; progress vẫn kéo được |

- Dùng `expo-screen-orientation`: unlock `OrientationLock.DEFAULT` chỉ trong
  `ReelsScreen`, lock lại portrait khi rời screen.
- Xoay không restart player, không reset `currentTime`, không reset like/mute.
- QA bắt buộc cả 2 chiều + notch/Dynamic Island + gesture bar.

### 5.3 Gesture (phân giải xung đột)

| Gesture              | Hành vi                                                                 | Feedback                          |
| -------------------- | ----------------------------------------------------------------------- | --------------------------------- |
| Tap video            | Toggle play/pause                                                       | Icon center + haptics nhẹ         |
| Double-tap giữa/phải | Like + tim bay                                                          | Haptics medium, gọi `likePost` 1 lần |
| Double-tap trái/phải rìa | Tua ∓5s (`seekBy`) + label `-5s/+5s`                              | Không spam seek, debounce 300ms   |
| Long-press giữ       | `playbackRate=2` + badge `2x`                                           | Haptics khi vào/thoát x2          |
| Nhả long-press       | Về `1.0`                                                                | Ẩn badge                          |
| Kéo progress         | Scrub `currentTime`, pause tạm khi kéo, resume sau                      | Thumb 44pt touch target           |
| Swipe dọc            | Đổi page (native pager), pause cũ ngay                                  | Không delay chờ buffer            |
| Tap loa              | Toggle `MuteProvider` global                                            | Mọi surface cùng đổi              |

Thứ tự ưu tiên khi gesture chồng nhau: long-press > double-tap > tap.
Dùng timer phân biệt tap/double (∼250ms) như chuẩn social; long-press threshold ∼400ms.
Đổi page/background/error luôn reset `playbackRate=1`.

### 5.4 Trạng thái + resilience

- `shouldPlay = isActive && !userPaused && !playerFailed && !expired`.
- Hết hạn signed URL: timer `msUntilExpiry = expiresAt - now - 5p`; nếu `0 < ms < 10p`
  thì auto-refresh 1 lần qua `refreshPostVideo`; đang xem không chờ error.
- Retry: `expired` → refresh qua cache; `playerFailed` → remount tối đa 2 lần rồi giữ
  nút Retry thủ công + `logger.warn`. Không auto-loop vô hạn.
- Skeleton fullscreen khi `isPending` page đầu; `ListEmpty` khi không có reels;
  `ErrorState` + Retry khi lỗi mạng (giống feed).

---

## 6. Overlay, engagement, moderation

### 6.1 Overlay anatomy

```
[fullscreen video]
  top: progress (kéo được) + mute + ... 
  right-rail: like (count) / comment (count) / share / save / mute-toggle
  bottom: avatar + follow + displayName + @handle + time
          caption (2 dòng + xem thêm) + hashtag/mention tappable
          music row (nếu có) + duration + x2 badge khi active
  center: play icon khi pause / spinner khi buffering / tim bay khi double-tap
```

- Tap caption/author/hashtag/mention → `hrefs.post/user/hashtag` (feature-owned, entity không import router).
- Comment mở bottom-sheet, reuse query `postComments`, không fetch lại khi đã có cache.
- Share/save/follow reuse `PostShareButton`, `SaveButton`, `userRelationship`.

### 6.2 Like/comment/share/save

- Mọi like qua `likePost(qc, id)` canonical → feed/detail/profile/reels đồng bộ.
- Double-tap like có animation tim nhưng chỉ gọi API 1 lần (guard `likedByMe`).
- Comment count lấy từ canonical post; không tự tăng local.

### 6.3 Moderation

- `...` sheet: Report / Block / Mute / Hide ("Không quan tâm") + Save.
- Hide → filter local `hiddenIds` như `FeedList`, không refetch.
- Block/mute → `removePostEverywhere` nếu cần + toast xác nhận.
- 18+/RESTRICTED nhạy cảm → blur + nút "Xem" (opt-in mỗi item).
- Không log caption/text vào analytics/crash report.

---

## 7. View-count và analytics

### 7.1 View-count

- Điều kiện beacon: `isActive && visible && playTimeMs >= 2000`.
- Mỗi `(postId, sessionView)` beacon tối đa 1 lần.
- Payload đề xuất: `{ durationMs: watchedMs }`.
- Hiển thị: reuse `likeCount` pattern; thiếu field backend thì ẩn, không fake `1.2M`.

### 7.2 Analytics events (đề xuất)

```
reels_open, reels_page_view { postId, index, orientation },
reel_play, reel_pause, reel_x2_enter/exit, reel_seek { from, to },
reel_like, reel_comment_open, reel_share, reel_save, reel_follow,
reel_skip { watchMs<2000}, reel_hide, reel_report, reel_block/mute,
playback_error { postId, code }, playback_expired_refresh
```

- Dùng `shared/analytics` client hiện tại; không chứa PII/caption.

---

## 8. Backend contract đề xuất

> Chưa final. Ghi vào spec để backend chốt song song, không block UI bằng mock sai shape.

```ts
// GET /api/feed/reels?cursor=
type ReelsPageResponse = {
  items: PostResponseDto[]; // = shape home-main, single video READY-only
  nextCursor: string | null;
};

// POST /posts/:id/view
type ViewBeaconRequest = { durationMs: number };
type ViewBeaconResponse = { ok: true };
```

- Envelope `{ success, data, ... }`, path prefix `/api`.
- Phân trang cursor như `homeFeed`; page rỗng khi Content lọc id thì chấp nhận
  short page (theo `feed/timeline` D6/D10 trong OpenAPI).
- Signed URL: video 6h, ảnh 15p; cover RESTRICTED dùng chung `expiresAt` video.
- Rate-limit view beacon riêng, không dùng chung 429 upload (10 video/giờ).

Khi backend land: `orval` codegen nếu có schema → `endpoints.reelsFeed()` +
`queryKeys.reelsFeed()` + `queries/use-reels-feed.ts` (copy pattern
`fetchHomeFeedPage` + `hydratePost`).

---

## 9. Hành vi hệ thống

| Mục          | Spec                                                                 |
| ------------ | -------------------------------------------------------------------- |
| Mất mạng     | Giữ frame + poster, hiện Retry thủ công; online lại mới retry         |
| Data-saver   | 4G: chỉ preload poster + chờ tap mới mount player; WiFi: preload ±1   |
| Pin yếu      | Tắt preload, giảm `timeUpdateEventInterval`, không `keep-awake`       |
| Background   | Pause + reset x2 về 1; export/upload composer vẫn abort như spec cũ  |
| Resume       | Giữ `currentTime` trong session khi vuốt đi/vuốt lại; không persist   |
| Bộ nhớ       | Tối đa 3 player; unmount giải phóng texture; không share player       |
| Giảm chuyển động | Tắt animation tim bay/spring, chỉ opacity; preview vẫn chạy sau thao tác chủ động |
| A11y         | `Play/Pause/Mute/Seek/Like/Comment/Share` label đầy đủ; TalkBack/VoiceOver QA |

---

## 10. Nghiệm thu (Definition of Done)

### 10.1 Verify tự động (mỗi PR)

```bash
pnpm typecheck
pnpm lint
pnpm test -- --ci
pnpm lint:boundaries
pnpm check:tokens

# boundary greps
rg "setQueryData" src/features             # = 0 (chỉ entities/post/cache.ts)
rg "from '@/features/feed" src/features/reels # = 0 (cấm import feed)
rg "expo-haptics" src/entities src/features  # = 0 (chỉ shared/*)
```

### 10.2 Device QA bắt buộc (ghi vào PR)

- iOS thật + Android thật, light/dark, 360/390/430pt, portrait + landscape.
- 20 reels liên tục: 1 active duy nhất, preload ±1, không blank, không drop frame.
- Tap / double-tap / long-press x2 / seek / xoay: không xung đột, nhả x2 về 1x.
- Background/foreground, blur tab (mở detail rồi back) → pause/resume đúng.
- Signed URL RESTRICTED hết hạn giữa chừng → tự refresh, không chết hình.
- Offline → Retry thủ công; online lại → play.
- 18+/blocked/muted → blur/ẩn đúng; report/block toast đúng.
- Maestro/E2E reels flow pass (giống `video-feed.yaml` pattern).

### 10.3 Tiêu chí product

- [ ] Pager dọc mượt, không phát 2 tiếng cùng lúc
- [ ] x2 + seek + xoay hoạt động cả 2 chiều
- [ ] Like/comment/share/save/follow đồng bộ feed/detail/reels
- [ ] View-count không spam API, không đếm lướt qua
- [ ] Không crash vì hết native player sau 10+ video
- [ ] Không vỡ dev-client cũ (fallback khi thiếu `pager-view`/orientation)

---

## Phụ lục A. File map đề xuất (chưa code)

```text
src/features/reels/
  queries/use-reels-feed.ts        # fetchHomeFeedPage pattern, hydrate canonical
  hooks/use-reels-active-index.ts  # pure function, test được
  components/reels-pager.tsx       # PagerView vertical
  components/reels-page.tsx        # 1 page fullscreen
  components/reels-video.tsx       # wrapper PostVideo layout="fullscreen"
  components/reels-overlay.tsx     # right-rail + bottom + progress seek
  components/reels-more-sheet.tsx  # report/block/mute/hide
  components/reels-skeleton.tsx
  screens/reels-screen.tsx         # glue + orientation lock + focus/blur
  analytics.ts
src/shared/api/endpoints.ts        # reelsFeed(cursor), postView(id)
src/shared/query/query-keys.ts     # reelsFeed()
src/entities/post/cache.ts         # tái dùng, không sửa trừ khi cần view-count cache
```

## Phụ lục B. TestIDs (không đổi khi đã chốt)

```
reels-screen, reels-pager, reels-page-<id>,
reels-video-<id>, video-toggle-<id>, video-mute-<id>, video-retry-<id>,
reels-like-<id>, reels-comment-<id>, reels-share-<id>, reels-save-<id>,
reels-follow-<id>, reels-more-<id>, reels-progress-<id>, reels-x2-badge
```

## Phụ lục C. Quyết định mở (ghi nhận, không block v1)

1. `durationMs` backend bổ sung khi nào? Trước đó client ẩn duration label.
2. Multi-rendition HLS có không? Không thì giữ D20 (không chọn chất lượng).
3. Seek tolerance/precision cho HLS dài >60s? Đo sau khi có backend thật.
4. Landscape có giữ right-rail hay chuyển bottom-bar? Quyết ở design review với `feel-spec`.
