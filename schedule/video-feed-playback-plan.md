# Plan Video Feed Playback (VF0 → VF6)

> Đánh giá production video home feed → kế hoạch thi công.
> Mỗi mục `VF*.x` = **1 PR độc lập**. Không gộp 2 mục vào 1 PR.
> Route giữ thin. Feature không import feature. Entity không import feature. `shared` không import features/entities.

| Trường | Giá trị |
|---|---|
| Ngày | 2026-12-13 |
| Phạm vi | Home feed video: layout, player lifecycle, viewability, UX tap-to-play, mute global, resilience |
| Liên quan | `AGENTS.md`, `docs/feel-spec.md`, `schedule/feel-plan.md` (PF2.1, PF2.2, PF0.5) |
| Nền tảng | Expo SDK 57, RN 0.86, `expo-video ~57.0.4`, `expo-image`, FlashList 2.0.2 |
| Trạng thái plan | Done — đã implement 2026-12-13, verify `typecheck/lint/boundaries/tokens/test` xanh |

---

## 0. Hiện trạng (đối chiếu code)

| File | Vấn đề thật |
|---|---|
| `src/entities/post/video.ts:53` | `VIDEO_ASPECT_RATIO = 9/16` ép mọi video feed thành khung cao ~693px (width 390). Feed scroll mà dùng ratio TikTok-pager → scroll mỏi, viewability vỡ. Single image là `4:5 capped 420`, không nhất quán. |
| `src/entities/post/ui/post-video.tsx` | Overlay 2 pill `play + mute` luôn hiện ở bottom (`padding:4`), không tap-to-play trên video. `muted` là `useState(true)` per-item. `userPaused` reset bằng render-phase `setState` (dòng 61-66). `key={playbackUrl-playerKey}` remount cả player khi retry. Không progress/duration/fullscreen. |
| `src/shared/ui/video/video-view.tsx` | `useVideoPlayer` per mount, `loop=true`, `muted=true` hardcode lúc init. `shouldPlay` chỉ `play()/pause()`. Không lazy-mount, không release chủ động. `surfaceType="textureView"`固定. Poster hiện tới `firstFrame` nhưng không `cachePolicy`. Error chỉ trả frame `Video unavailable`, không log, không mã lỗi. |
| `src/features/feed/components/feed-list.tsx` | `FlashList` thiếu `estimatedItemSize`, `drawDistance`, `recycle` tuning. `handleViewableItemsChanged` đọc `getPostData(qc,id)?.media[0]?.kind` — cache miss → `none` → video không active. `FeedItem` không memo → mỗi `setActiveVideoId` re-render cả list. `VIEWABILITY_CONFIG 65% + 400ms` quá cao cho video cao 693px. |
| `src/features/feed/hooks/use-active-video-id.ts` | Pure `pickActiveVideoId` chỉ check `media[0]`. Post multi-media (`length>1`, `media[0]` là video) vẫn bị mark active dù `PostCard` render `MediaGrid` tĩnh (không có player tiêu thụ). Không ưu tiên item center. |
| `src/entities/post/ui/post-card.tsx:157-167` | `singleVideo` chỉ khi `length===1`. Multi có video → rơi vào `MediaGrid`. Logic `hideSingleVideo` cho non-owner đúng hướng nhưng làm post mất media hoàn toàn (chỉ còn body/like). |
| `src/entities/post/ui/media-grid.tsx:175-180` | Video tile là `View` tối + badge play, **bỏ qua `thumbnailUrl` hoàn toàn**. Không duration, không phân biệt PENDING/READY. |
| `src/entities/post/video.ts:67-82` + `cache.ts:36-59` | `isVideoPlaybackExpired` đúng (skew 5p). Nhưng `PostVideo` tính 1 lần per render, không timer → hết hạn giữa lúc xem không tự refresh. `refreshPostVideo` invalidate + fetch lại là đúng, nhưng retry non-expired chỉ bump key (remount) không giới hạn, không backoff, không log observability. |
| `package.json` | Không có `zustand/jotai`. Global state mẫu là `createContext` (`SessionProvider`, `ThemeProvider`). Mute global nên theo pattern này, không thêm dep. |

Quyết định trước đây bị ảnh hưởng: `schedule/feel-plan.md` PD8 (video grid = tile + play, 1 video → PostVideo) vẫn giữ, chỉ bổ sung thumbnail + duration. PF2.2 (overlay icons) được thay bằng tap-to-play trong plan này.

---

## 1. Quyết định đã chốt (2026-12-13, với user)

| # | Quyết định | Chốt |
|---|---|---|
| D1 | Layout single video feed | **4:5 capped 480–520px** như FB/IG. 9:16 chỉ dùng trong viewer/fullscreen. |
| D2 | Phạm vi | **Full P0+P1**: layout + lazy player + FlashList + thumbnail + viewability (P0) + tap-to-play + mute global + progress + retry giới hạn + auto-refresh expiry (P1). |
| D3 | Mute | **Global store** (`createContext`, nhớ qua scroll, unmute 1 lần → các video sau có tiếng). |
| D4 | Interaction | **Tap-to-play**: tap video toggle play/pause, nút mute nhỏ góc phải, center icon chỉ hiện khi pause/loading. |
| D5 | File plan | **File mới** `schedule/video-feed-playback-plan.md`, không sửa `feel-plan.md`. |

Không PR nào được đổi D1–D5; nếu buộc đổi, ghi §7 rồi sửa plan ở PR docs riêng.

---

## 2. Nguyên tắc thi công

1. **Boundary giữ nguyên** (`AGENTS.md`): `src/app` chỉ re-export screen. `features/feed` import `entities/post` + `shared`. `entities/post` không import features. `shared/ui/video` dumb, không biết Post. Cache `setQueryData` chỉ trong `entities/post/cache.ts`.
2. **Không thêm native dep**. Không `zustand`, không UI kit. Mute = `createContext + useState` theo mẫu `SessionProvider`.
3. **Không đổi `testID` hiện có** (`post-video-<id>`, `video-toggle-<id>`, `video-mute-<id>`, `video-retry-<id>`, `media-grid-<id>`). Thêm mới thì thêm test.
4. **1 PR = 1 mục VF**. Mỗi PR xanh:
   ```bash
   pnpm typecheck
   pnpm lint
   pnpm test -- --ci
   pnpm lint:boundaries
   pnpm check:tokens
   ```
5. PR video phải có clip máy thật (iOS + Android): scroll 20 bài có 5 video, tap, mute, background/foreground, hết hạn signed URL.
6. **Media stack**: `expo-image` + `expo-video` + `expo-audio` (nếu cần). Không dùng `react-native-video`.
7. Docs SDK chuẩn: `https://docs.expo.dev/versions/v57.0.0/` (expo-video: `useVideoPlayer` + `VideoView` + `useEvent`) — đọc trước khi đụng `video-view.tsx`.

---

## 3. Kiến trúc mục tiêu

### 3.1 Layout

- Feed single video: `aspectRatio 4/5`, `maxHeight 520` (giống single image `4:5 capped 420`, nâng cap lên 520 cho video đỡ crop). Full-bleed khi `surface="flat"`, rounded khi `surface="card"`.
- `VIDEO_ASPECT_RATIO (9/16)` giữ lại nhưng **chỉ dùng ở viewer/detail fullscreen**, không dùng ở feed. Thêm:
  ```ts
  export const FEED_VIDEO_ASPECT_RATIO = 4 / 5;
  export const FEED_VIDEO_MAX_HEIGHT = 520;
  ```
- Multi-media: giữ grid vuông hiện tại, chỉ thay nội dung tile (thêm thumbnail + duration + status).
- Detail single video: giữ autoplay `isActive=true`, có thể dùng 9:16 hoặc 4:5 tùy viewer (quyết ở VF1, mặc định detail dùng cùng 4:5 để nhất quán, viewer fullscreen mới 9:16/contain).

### 3.2 Player lifecycle

- Chỉ mount `SharedVideoView` (native player) khi item **active hoặc near-viewport**. Xa viewport → unmount về poster tile (tiết kiệm textureView).
- Đơn giản nhất đạt chuẩn mà không cần pool: `PostVideo` nhận thêm `prefetchNearby: boolean`. `FeedList` truyền `isVideoActive` (active) + `isNearViewport` (viewable ±2). Chỉ khi một trong hai true mới mount player; còn lại render poster + play badge.
- `FlashList` bổ sung: `estimatedItemSize`, `drawDistance`, `onEndReachedThreshold` giữ 0.5, giữ `viewabilityConfig` mới (xem §VF3).
- Không share `useVideoPlayer` instance giữa các `VideoView` (docs cấm).

### 3.3 State

- `src/shared/media/mute-provider.tsx` (mới): `MutedContext { muted: boolean; toggle(): void; setMuted(): void }`, default `true` (autoplay mute theo policy iOS/Android). `PostVideo` bỏ `useState(muted)` local, đọc từ context. Detail/viewer dùng chung.
- `userPaused` giữ per-item (mỗi card nhớ mình có bị user pause không) nhưng chuyển từ render-phase setState sang `useEffect` chuẩn.
- `shouldPlay = isActive && !userPaused && !playerFailed && !expired`. Mute không ảnh hưởng `shouldPlay`.

### 3.4 Interaction

- Tap toàn khung video → toggle `userPaused`. Nút mute riêng góc trên-phải (hitSlop 44, visual 32). Center overlay chỉ hiện khi `!shouldPlay` (paused) hoặc `status==="loading"` (spinner). Không còn 2 pill bottom thường trực.
- Progress: P1 tối thiểu — thanh mỏng bottom (2px, `primary` trên `overlay`) bind `currentTime/duration` qua `useEvent(player, 'timeUpdate')` (SDK 57 có). Không scrub ở feed (scrub để viewer). Duration text chỉ ở MediaGrid tile + viewer.
- Haptic nhẹ khi toggle (đã có `expo-haptics` dep, dùng qua `shared/lib` nếu có util, không import trực tiếp ở feature).

---

## 4. Work breakdown

### VF0 — Mute provider + video constants

**Tạo**
```text
src/shared/media/mute-provider.tsx
src/shared/media/__tests__/mute-provider.test.tsx
```

**Sửa**
```text
src/shared/media/index.ts              # export mới (nếu có index)
src/entities/post/video.ts             # thêm FEED_VIDEO_* constants
src/entities/post/video.test.ts        # nếu có; thêm test constants
```

**Contract**
- `MuteProvider` pattern `SessionProvider`: `createContext`, `useMemo`, default `muted=true`. Hook `useMuted() -> { muted, setMuted, toggle }`, throw khi thiếu provider (fail-fast như `useTheme`).
- `FEED_VIDEO_ASPECT_RATIO = 4/5`, `FEED_VIDEO_MAX_HEIGHT = 520`. Giữ `VIDEO_ASPECT_RATIO = 9/16` cho viewer, đánh dấu `@deprecated-for-feed` bằng comment, không xóa (viewer dùng).
- Không đụng player, không đụng feed. Không thêm dep.

**Xong khi**
- [ ] Test: default muted true, toggle đổi, 2 consumer cùng value.
- [ ] `pnpm lint:boundaries` pass (shared không import entities/features).

**Rủi ro**: provider lồng ở đâu — để VF1 wire (app-providers), VF0 chỉ tạo + test.

---

### VF1 — Feed layout 4:5 + wire mute provider

**Sửa**
```text
src/app-providers.tsx                  # bọc MuteProvider (giữ thứ tự Session → Theme → Mute)
src/entities/post/ui/post-video.tsx    # dùng FEED_* ở feed, rounded logic giữ
src/shared/ui/video/video-view.tsx     # default aspectRatio 4/5 cho feed, prop vẫn override được 9/16 ở viewer
src/entities/post/ui/__tests__/post-video.test.tsx
```

**Contract**
- `PostVideo` thêm prop `feedAspectRatio?: boolean` hoặc `layout?: "feed" | "fullscreen"` (optional, default `"feed"` để không vỡ API cũ). Feed → `4/5 + maxHeight 520`. Fullscreen/viewer → `9/16`.
- `SharedVideoView` default `aspectRatio = 4/5` (đổi từ `16/9`), vẫn nhận override.
- Bỏ render-phase `setState` (dòng 61-66 `post-video.tsx`) → chuyển sang `useEffect(() => { if (isActive) setUserPaused(false); }, [isActive])` + giữ `prevActive` ref nếu cần tránh loop.
- `muted` đọc từ `useMuted()`, xóa `useState(muted)` local. Nút mute gọi `toggle()`.
- `frame` style: `width 100%`, `aspectRatio 4/5`, `maxHeight 520`, `overflow hidden`.

**Xong khi**
- [ ] Feed video cao ≈ image (không còn 693px). Scroll 10 bài không mỏi.
- [ ] Test cập nhật aspect, mute toggle global (2 card cùng đổi).
- [ ] Ảnh light/dark 360–430pt.

**Rủi ro**: snapshot cũ expect 9:16 → cập nhật test cùng PR. Viewer vẫn 9:16 nên phải truyền `layout="fullscreen"` rõ ràng.

---

### VF2 — Lazy mount player + FlashList tuning

**Sửa**
```text
src/entities/post/ui/post-video.tsx
src/features/feed/components/feed-list.tsx
```

**Contract**
- `PostVideo` props thêm (optional): `isNearViewport?: boolean` (default `false`). Chỉ mount `SharedVideoView` khi `isActive || isNearViewport`. Còn lại render `PosterTile` (expo-image thumbnail + badge play + spinner nếu processing). Unmount = release texture tự động.
- `FeedList`: thêm `estimatedItemSize` (tính từ 4:5 + header 56 + body + actions ≈ 620–680, đo thật rồi chốt số), `drawDistance={540}`, `maintainVisibleContentPosition` nếu FlashList 2.x hỗ trợ (không bắt buộc). `renderItem` bọc `memo(FeedItem)`.
- `onViewableItemsChanged` dùng `useCallback` + `viewabilityConfigCallbackPairs` nếu cần 2 ngưỡng (active vs near). Tối thiểu: active = ngưỡng §VF3, near = `itemVisiblePercentThreshold: 10`.
- Không đổi `testID`, không đổi callback navigation.

**Xong khi**
- [ ] Lướt 20 bài có 10 video: chỉ 1–3 player mounted (check profiler / `onFirstFrameRender` log). Không còn N player paused ngầm.
- [ ] Scroll không blank flash, không drop frame trên máy thật.
- [ ] Test: far item không mount `VideoView`, near item mount poster, active mount player.

**Rủi ro**: `estimatedItemSize` sai → blank/jump. Đo 3 cỡ màn (320/390/430) rồi chốt. `textureView` trên Android vẫn tốn — QA kỹ.

---

### VF3 — Viewability + active-video selector đúng

**Sửa**
```text
src/features/feed/hooks/use-active-video-id.ts
src/features/feed/hooks/__tests__/use-active-video-id.test.ts
src/features/feed/components/feed-list.tsx
src/entities/post/ui/post-card.tsx        # chỉ nếu cần prop isNearViewport
```

**Contract**
- `pickActiveVideoId` signature mới (backward-compat, thêm optional):
  ```ts
  pickActiveVideoId(viewableIds: string[], metaById: ReadonlyMap<string, { kind: FeedMediaKind; mediaCount: number }>): string | null
  ```
  Chỉ active khi `kind==="video" && mediaCount===1`. Multi-video không active (vì render Grid tĩnh). Ưu tiên id đầu tiên (FlashList đã sort theo visibility). Giữ pure function để test.
- `FeedList.handleViewableItemsChanged`: đọc `media.length` từ cache (không chỉ `media[0].kind`). Cache miss → bỏ qua (không set active sai). Thêm `keyExtractor` ổn định.
- `VIEWABILITY_CONFIG`: `itemVisiblePercentThreshold: 50`, `minimumViewTime: 350` cho video 4:5 capped (thấp hơn 65 cũ vì khung đã lùn hơn). Near-viewport config riêng `10%` để preload poster.
- `useFocusEffect` blur + `AppState background` clear active giữ nguyên (đã đúng).

**Xong khi**
- [ ] Test: single video → active; multi (video đầu) → null; image → null; cache miss → null; 2 video cùng visible → cái đầu wins.
- [ ] Lướt nhanh không chớp tắt (dwell 350ms).
- [ ] Maestro `video-feed.yaml` pass.

**Rủi ro**: đổi signature hàm pure → sửa test cũ cùng PR. Không để `getPostData` trong loop gây jank — đọc 1 lần per id, không fetch.

---

### VF4 — MediaGrid thumbnail + status thật

**Sửa**
```text
src/entities/post/ui/media-grid.tsx
src/entities/post/ui/__tests__/media-grid.test.tsx
```

**Contract**
- `MediaTile` video: render `expo-image thumbnailUrl` (nếu có) + overlay tối 30% + badge play + duration label (nếu backend có, không thì bỏ, không fake). Không thumbnail → giữ tile tối hiện tại (fallback).
- `Image` thêm `cachePolicy="memory-disk"`, `transition={200}` (giống image tile). `accessible` label giữ `Video i of n`.
- Không fetch, không navigation. Props không đổi (`media`, `onPress`, `maxHeight`, `variant`, `testID`). TestID tile video giữ `…-video` để Maestro không vỡ.
- PENDING/PROCESSING trong grid: spinner nhỏ + text `Processing` (không chiếm cả khung như single).

**Xong khi**
- [ ] Post 2–4 media có video hiện thumbnail thật, CTR viewer tăng (QA mắt).
- [ ] Test: có thumbnail → image; không thumbnail → fallback; image tile không đổi.
- [ ] Không thêm network request per row (check query log).

---

### VF5 — Tap-to-play UX + progress tối thiểu (P1)

**Sửa**
```text
src/entities/post/ui/post-video.tsx
src/shared/ui/video/video-view.tsx
src/shared/ui/video/__tests__/video-view.test.tsx
src/entities/post/ui/__tests__/post-video.test.tsx
```

**Contract**
- `PostVideo`: toàn khung `Pressable` toggle `userPaused` (tap video = play/pause). Bỏ 2 pill bottom thường trực. Nút mute góc trên-phải (`position absolute, top 8, right 8`, hitSlop 44). Center overlay chỉ khi `!shouldPlay` (icon play lớn 56, nền `overlay` 40%) hoặc loading (spinner). `accessibilityLabel`/`accessibilityHint` đầy đủ (`Pause video`, `Play video`, `Mute/Unmute`).
- `SharedVideoView`: thêm progress bar mỏng (prop `showProgress?: boolean`, default `false`; feed bật, viewer bật + scrub sau). Dùng `useEvent(player, 'timeUpdate', ...)` lấy `currentTime/duration` (guard `duration>0`). Bar `height 2`, `backgroundColor border`, fill `primary`, `position absolute bottom 0`. Không scrub ở feed.
- Giữ `loop=true`, `contentFit="cover"`, `contentType="hls"`, `useCaching=false` cho HLS. `onError` gọi `onErrorRef` + `logger.warn` (thêm observability, không chỉ set flag).
- Haptic nhẹ khi toggle play (qua shared util nếu có, không import `expo-haptics` trực tiếp ở entity — check `shared/lib/haptics` ở PF0.1, nếu chưa có thì bỏ haptic ở PR này, không block).

**Xong khi**
- [ ] Tap video toggle ngay (<100ms cảm nhận), mute global nhớ qua scroll.
- [ ] Progress chạy mượt, không re-render cả card mỗi tick (bar là component memo riêng, update qua shared value hoặc state local của bar).
- [ ] Reduce motion: không spring scale, chỉ opacity.
- [ ] Device QA iOS + Android + TalkBack/VoiceOver.

**Rủi ro**: `timeUpdate` fire nhiều → re-render. Tách `VideoProgressBar` memo, chỉ nó subscribe time. Không để `setState` per frame lên `PostVideo`.

---

### VF6 — Resilience: expiry timer + retry giới hạn (P1)

**Sửa**
```text
src/entities/post/ui/post-video.tsx
src/entities/post/cache.ts                 # chỉ nếu cần helper mới
src/entities/post/__tests__/cache.test.ts  # nếu có
```

**Contract**
- Expiry: `PostVideo` dùng `useEffect` timer. Tính `msUntilExpiry = Date.parse(expiresAt) - Date.now() - skew(5p)`. Nếu `0 < ms < 10p` → `setTimeout(refresh)` 1 lần (dùng `refreshPostVideo` hoặc `refreshVideo` injected). Đang xem mà hết hạn → tự refresh, không chờ error. Hủy timer khi unmount/URL đổi.
- Retry: phân biệt `expired` vs `playerFailed`. `expired` → refresh qua cache (đã có). `playerFailed` (codec/network) → bump `playerKey` tối đa **2 lần**, sau đó giữ nút Retry manual + log `logger.warn("[post-video] playback failed", { postId })`. Không auto-loop vô hạn. Nút `Retry` hiện tại giữ `testID video-retry-<id>`.
- Loading skeleton single video (non-owner đã bị `PostCard` ẩn) giữ nguyên cho owner; non-owner vẫn ẩn để không chiếm feed (logic `hideSingleVideo` không đổi).
- Không extend token local (cấm). Chỉ backend refresh.

**Xong khi**
- [ ] Test: timer refresh đúng 1 lần trước expiry; retry quá 2 lần không tự remount nữa; expired gọi `refreshPostVideo`, non-expired không gọi.
- [ ] Log lỗi có `postId`, không crash khi offline.
- [ ] QA: bật airplane giữa lúc xem → Retry manual hiện, tắt airplane → Retry thành công.

---

## 5. Verify chung (mỗi PR)

```bash
pnpm typecheck
pnpm lint
pnpm test -- --ci
pnpm lint:boundaries
pnpm check:tokens

# boundary greps
rg "setQueryData" src/features              # = 0 (chỉ entities/post/cache.ts)
rg "expo-haptics" src/entities src/features # = 0 (chỉ shared/lib nếu có)
rg "VIDEO_ASPECT_RATIO" src/                 # chỉ viewer/detail, không còn feed
```

Device QA bắt buộc (ghi vào PR):
- Light/dark, 360 + 390 + 430pt.
- Feed 20 bài (5 video single + 2 multi + 1 processing + 1 failed): scroll mượt, chỉ 1 video kêu/hình tại 1 thời điểm, mute nhớ, tap toggle đúng.
- Background/foreground, blur tab (mở detail rồi back) → video cũ pause.
- Signed URL hết hạn (dùng RESTRICTED test) → tự refresh, không chết giữa chừng.
- Offline → Retry manual, online lại → play.
- Maestro: `video-feed.yaml`, `auth-and-feed.yaml` pass (sửa selector cùng PR nếu đổi).

---

## 6. Thứ tự + trạng thái

```text
VF0 mute-provider + constants (S, không phụ thuộc)
  └─> VF1 layout 4:5 + wire mute (M, cần VF0)
        └─> VF2 lazy mount + FlashList (M, cần VF1)
              └─> VF3 viewability selector (S, cần VF2)
VF4 grid thumbnail (S, chỉ cần VF0, song song VF1-VF3)
VF5 tap-to-play + progress (M, cần VF1+VF2)
VF6 expiry timer + retry (S, cần VF5)
```

| Mục | Trạng thái | Size | Ghi chú |
|---|---|---|---|
| VF0 — Mute provider + constants | [x] | S | `shared/media`, không dep mới |
| VF1 — Layout 4:5 + wire mute | [x] | M | Đổi default aspect, sửa test snapshot |
| VF2 — Lazy mount + FlashList | [x] | M | `drawDistance 540`, memo, poster-only (FlashList v2 không còn `estimatedItemSize`) |
| VF3 — Viewability selector | [x] | S | Pure function, dễ test |
| VF4 — Grid thumbnail | [x] | S | Cache-only, không fetch |
| VF5 — Tap-to-play + progress | [x] | M | Tách progress bar memo |
| VF6 — Expiry + retry giới hạn | [x] | S | Timer + logger |

---

## 7. Quyết định mở (cần chốt khi implement)

1. `estimatedItemSize` chốt số nào? Đo sau VF1 trên 390pt rồi ghi vào PR VF2, không đoán trước.
2. Detail dùng 4:5 hay 9:16? Mặc định 4:5 cho nhất quán; nếu design muốn detail 9:16 thì truyền `layout="fullscreen"` ở detail screen (1 dòng).
3. Duration lấy ở đâu? Backend `PostMedia` hiện không có `duration`. VF4/VF5 hiển thị duration chỉ khi có field; nếu không, bỏ duration, không fake. Nếu cần, tạo ticket backend riêng, không block plan này.
4. Scrub/seek ở viewer có làm không? Ngoài phạm vi plan này (để `media-viewer` PF8.2). Feed chỉ progress readonly.
