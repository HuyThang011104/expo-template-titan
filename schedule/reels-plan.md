# Plan Reels — Pager Fullscreen + x2/Seek/Landscape (R0 → R7)

> Spec: `docs/spec/reels.md` v0.1 Draft — file này **không thay đổi quyết định** trong spec.
> Mỗi mục `R*.x` = **1 PR độc lập**. Không gộp 2 mục vào 1 PR.
> Khi code khác spec, ghi vào §8 rồi sửa spec ở PR docs riêng — không sửa spec trong PR feature.
>
> Điều kiện backend: `openapi/openapi.json` **chưa có** `/api/feed/reels`, `durationMs`,
> `POST /posts/:id/view`. R0 code theo contract **đề xuất** trong spec §0.2 + mock;
> khi backend land: `contract:sync → verify → codegen`, không sửa tay file vendored.

| Trường | Giá trị |
|---|---|
| Spec | `docs/spec/reels.md` v0.1 Draft |
| Trạng thái plan | Draft — chưa bắt đầu |
| Ngày | 2026-12-15 |
| Phạm vi | Reels viewer: pager dọc, 1 active, tap/double-tap/long-press x2, seek kéo, portrait+landscape, overlay, view-count, moderation |
| Không làm | PiP/phát nền, chọn chất lượng thủ công, captions, duet/template (spec D20) |
| Liên quan | `AGENTS.md`, `docs/spec/video-composer.md`, `schedule/video-feed-playback-plan.md` (VF0–VF6 đã land) |
| Nền tảng | Expo SDK 57, RN 0.86.3, `expo-video ~57.0.4`, `react-native-pager-view 8.0.2`, `expo-image`, `expo-screen-orientation` (thêm mới) |
| Không hỗ trợ | Web, Expo Go, simulator/emulator là nghiệm thu |

Docs SDK chuẩn (đọc trước khi đụng player/pager/orientation):
`https://docs.expo.dev/versions/v57.0.0/` → `sdk/video` (`useVideoPlayer` + `VideoView` +
`useEvent`, `playbackRate`, `seekBy`, `timeUpdateEventInterval`), `sdk/view-pager`
(`react-native-pager-view`), `sdk/screen-orientation`.

---

## 0. Hiện trạng (đối chiếu code, 2026-12-15)

| Hạng mục | Trạng thái thật |
|---|---|
| `features/reels` | Placeholder: `ReelsScreen` chỉ `EmptyState`, `index.ts` re-export. Tab + route đã giữ static — đúng, không phá |
| `entities/post` | Đã có kernel: `PostMedia video READY/PROCESSING/FAILED`, `displayUrl/playbackUrl/thumbnailUrl/expiresAt`, `PostVideo` (viewability, preload, retry, auto-refresh expiry), `PostCard`, `likePost` canonical |
| `shared/ui/video` | `SharedVideoView` đã đúng SDK 57: HLS `contentType="hls"`, `useCaching=false`, poster→firstFrame, progress memo, `onError` manual |
| `shared/media` | `MuteProvider` global, `upload.ts` direct-to-Stream, `video-info.ts` fallback picker — dùng lại, không làm mới |
| `video-composer` | Capture/trim/cover/overlay/audio/draft/export/publish đã land — Reels chỉ entry, không dựng pipeline mới |
| `comment` | `entities/comment` + post-detail đã có — Reels reuse bottom-sheet, không làm comment riêng |
| Pager | `react-native-pager-view 8.0.2` đã có trong `package.json`, **0 import** — R1 wire lần đầu dùng thật |
| Orientation | `app.config.ts` đang `orientation: portrait` — R3 phải mở per-screen bằng `expo-screen-orientation` (thêm dep + rebuild dev-client) |
| OpenAPI | `openapi/openapi.json` có `/api/feed/home-main|home-following|home-official|timeline`, **không có** `/api/feed/reels`, không có `durationMs`, không có `POST /posts/:id/view` |

---

## 1. Nguyên tắc thi công

1. **Boundary giữ nguyên** (`AGENTS.md`): `src/app` chỉ re-export. `features/reels` → `entities/post` + `shared`. `entities/post` không import features. `shared` không import features/entities. **Cấm** `features/reels` import `features/feed/*`.
2. **1 PR = 1 mục R**. PR lớn nhất được phép: 1 component + test của nó.
3. **Không phá public API**: giữ props `PostVideo`/`SharedVideoView` hiện có; thêm optional (`layout="fullscreen"`, `isActive`, `isNearViewport` đã có — tái dùng).
4. **Không đổi `testID`** hiện có (`post-video-<id>`, `video-toggle-<id>`, `video-mute-<id>`, `video-retry-<id>`). TestID reels mới theo Phụ lục B spec.
5. **Không thêm dep** ngoài `expo-screen-orientation` (đã duyệt ở spec D-quyết định). Không `zustand`, không UI kit, không `react-native-video`.
6. Thêm dep native → **rebuild dev-client cả team** (giống PF0.1/R3). Ghi bước này vào PR description.
7. Mỗi PR phải xanh:
   ```bash
   pnpm typecheck
   pnpm lint
   pnpm test -- --ci
   pnpm lint:boundaries
   pnpm check:tokens
   ```
8. PR pager/player phải có clip máy thật (iOS + Android): 10 reels vuốt liên tục, tap/double/long-press x2/seek/xoay, background/foreground, hết hạn signed URL.
9. **Reuse trước, tạo mới sau**: like/comment/share/save/follow/report/block/mute/view đều qua entity có sẵn. Chỉ tạo mới `queries/use-reels-feed`, `hooks/use-reels-active-index`, `components/reels-*`.
10. Không log `playbackUrl/thumbnailUrl` raw, không log caption. Beacon view không gửi PII.

---

## 2. Thứ tự và phụ thuộc

```text
R0 contract + mock reels (S, không UI, không phụ thuộc)
  └─> R1 pager + player lifecycle (M, cần R0)
        └─> R2 gesture tap/double/long-press x2 (M, cần R1)
              └─> R3 seek kéo + landscape (L, cần R1+R2 + rebuild orientation)
R4 overlay engagement (M, cần R0+R1, song song R2/R3)
R5 moderation + view-count (M, cần R0+R4)
R6 resilience expiry/retry/background (S, cần R1)
R7 staging/device/e2e + cleanup (M, cần R0–R6)
```

- R0 xong mới code UI (không fake shape).
- R3 là PR nặng nhất (orientation + scrub HLS) — tách riêng, không gộp với R2.
- R4/R5 reuse entity nên có thể song song sau R1.

---

## 3. R0 — Contract alignment + fixtures + mock (không UI)

**Tạo**
```text
src/features/reels/queries/use-reels-feed.ts
src/features/reels/queries/__tests__/use-reels-feed.test.ts
src/features/reels/hooks/use-reels-active-index.ts
src/features/reels/hooks/__tests__/use-reels-active-index.test.ts
```

**Sửa**
```text
src/shared/api/endpoints.ts              # thêm reelsFeed(cursor), postView(id) — đề xuất, đánh dấu TBD-backend
src/shared/query/query-keys.ts           # thêm reelsFeed()
src/shared/api/mock-handlers.ts          # mock /api/feed/reels + view beacon
src/entities/post/__fixtures__.ts        # thêm fixtures reels: PUBLIC READY, RESTRICTED READY expiresAt+6h
```

**Contract**

- `ReelsPage = { postIds: string[], nextCursor: string | null }`, y hệt `HomeFeedPage`.
- `fetchReelsPage(qc, cursor)` → `client.get(endpoints.reelsFeed(cursor))` → `unwrapData` → `parsePost` từng item → `hydratePost(qc)` → `{ postIds }`. Item hỏng bỏ qua, không làm fail page (giống `fetchHomeFeedPage`).
- `useReelsFeed` = `useInfiniteQuery` với `queryKeys.reelsFeed()`, `prefetchPost` warm canonical như feed.
- `pickReelsActiveIndex(viewableIndices) => activeIndex` pure function: trả index đang chọn của pager (không đoán bằng % visible như feed). Test được không cần native.
- `endpoints.ts` thêm hàm nhưng ghi comment `TBD-backend: chờ OpenAPI`; mock trả shape đề xuất. Không sửa `homeFeed`.
- Không đụng `cache.ts` ở R0 (chỉ đọc qua `hydratePost`).

**Xong khi**

- [ ] Test: page hợp lệ → ids; item hỏng → skip; cursor null → đúng; `activeIndex` pure đúng.
- [ ] `pnpm lint:boundaries` pass (reels → post + shared, không → feed).
- [ ] Mock `/api/feed/reels` trả 3 READY (1 PUBLIC + 1 RESTRICTED + 1 PROCESSING bị server lọc — client assert không vào list nếu lọt).

**Rủi ro**: backend đổi shape → dừng R1, cập nhật spec §0.2 trước, không tự bịa field. `durationMs` thiếu thì client fallback (ghi TODO có test).

---

## 4. R1 — Pager + player lifecycle (nền của mọi thứ)

**Tạo**
```text
src/features/reels/components/reels-pager.tsx
src/features/reels/components/reels-page.tsx
src/features/reels/components/reels-skeleton.tsx
src/features/reels/components/__tests__/reels-pager.test.tsx
```

**Sửa**
```text
src/features/reels/screens/reels-screen.tsx   # thay placeholder bằng pager thật
src/features/reels/index.ts                    # export thêm useReelsFeed nếu route cần (giữ thin)
src/app/(app)/(reels)/index.tsx                # vẫn re-export, không thêm logic
```

**Contract**

- `ReelsPager`: `PagerView orientation="vertical"`, `initialPage=0`, `onPageSelected → setActiveIndex`. Chỉ `activeIndex` có `shouldPlay=true`.
- `ReelsPage`: wrapper `PostVideo layout="fullscreen"` với `isActive={i===activeIndex}`, `isNearViewport={abs(i-activeIndex)<=1}`. Xa hơn → poster `expo-image` + badge play, không mount player (giống VF2: tối đa ~3 player).
- Portrait: `9/16 cover` full-bleed. Landscape layout để R3, R1 chỉ portrait (ghi rõ TODO, không khóa portrait vĩnh viễn).
- `useFocusEffect` blur + `AppState background` → pause active (copy `FeedList` pattern). Foreground → resume nếu `!userPaused`.
- `VideoView`: `nativeControls={false}`, `contentFit="cover"`, `surfaceType="textureView"`, `onFirstFrameRender` ẩn poster, `loop=true`, `muted` từ `MuteProvider`.
- Skeleton fullscreen khi `isPending`; `EmptyState` khi rỗng; `ErrorState` + Retry khi lỗi (giống `HomeFeedScreen`).
- Giữ `testID` spec Phụ lục B: `reels-pager`, `reels-page-<id>`, `reels-video-<id>`.

**Xong khi**

- [ ] Vuốt 10 reels: đúng 1 tiếng/hình tại 1 thời điểm, chuyển page <150ms cảm nhận, không blank.
- [ ] Profiler: ≤3 `SharedVideoView` mounted; far page không có player.
- [ ] Background/foreground + blur tab pause/resume đúng.
- [ ] Maestro/e2e reels smoke pass (sửa selector cùng PR nếu cần).

**Rủi ro**: `PagerView` Android + `textureView` overlap — QA máy thật, không tin simulator. `onPageSelected` trễ trên low-end → debounce 100ms, không phát 2 player.

---

## 5. R2 — Gesture tap / double-tap / long-press x2

**Tạo**
```text
src/features/reels/lib/reels-gesture.ts              # pure state machine + test
src/features/reels/lib/__tests__/reels-gesture.test.ts
```

**Sửa**
```text
src/features/reels/components/reels-page.tsx
src/features/reels/components/reels-video.tsx         # nếu tách wrapper (optional, giữ props cũ)
src/entities/post/ui/post-video.tsx                   # chỉ thêm prop nếu cần playbackRate (optional, không đổi API cũ)
```

**Contract**

- Thứ tự ưu tiên: **long-press > double-tap > tap**. Tap 250ms debounce để chờ double; long-press threshold ~400ms.
- Tap: toggle `userPaused` + icon center + haptics nhẹ (qua `shared/lib` nếu có, không import `expo-haptics` trực tiếp ở entity/feature).
- Double-tap giữa/phải: like 1 lần qua `likePost(qc,id)` + tim bay. Double-tap rìa trái/phải: `seekBy(∓5)` + label `-5s/+5s`, debounce 300ms, không spam seek.
- Long-press giữ: `player.playbackRate = 2` + badge `2x` (`reels-x2-badge`) + haptics vào; nhả: về `1.0` + ẩn badge + haptics ra. Đổi page/pause/background/error → reset về 1.
- `preservesPitch` giữ default `true` (đỡ méo tiếng khi x2).
- Không persist tốc độ; x2 là trạng thái tạm per-page trong RAM.

**Xong khi**

- [ ] Test pure: tap/double/long phân biệt đúng; like chỉ gọi 1 lần khi double nhanh 3 lần.
- [ ] Device: tap không nhầm thành x2, double-tap tua không giật, nhả x2 về 1 ngay.
- [ ] Reduce motion: tắt tim bay spring, chỉ opacity.
- [ ] TalkBack/VoiceOver đọc được Play/Pause/Like/2x.

**Rủi ro**: gesture conflict với `PagerView` swipe dọc — vuốt phải ăn swipe, không ăn long-press. QA vuốt chéo/xiên.

---

## 6. R3 — Seek kéo + landscape (PR nặng nhất, rebuild 1 lần)

**Sửa**
```text
package.json / app.config.ts (qua plugin nếu cần)  # expo-screen-orientation (npx expo install)
src/features/reels/screens/reels-screen.tsx         # lock/unlock orientation per-screen
src/features/reels/components/reels-pager.tsx
src/features/reels/components/reels-page.tsx
src/features/reels/components/reels-overlay.tsx     # progress kéo được (tạo ở R4 hoặc stub ở R3 — ghi rõ)
src/shared/ui/video/video-view.tsx                   # chỉ nếu cần expose seek props (optional)
```

**Contract**

- Thêm `expo-screen-orientation`. Vào `ReelsScreen`: `lockAsync(OrientationLock.DEFAULT)` (cho xoay tự do trong reels); rời screen: về `PORTRAIT_UP`. Ghi rebuild dev-client vào PR.
- Portrait: `9:16 cover` full-bleed. Landscape: `16:9 contain` letterbox đen, giữ `currentTime`, giữ like/mute, overlay relayout (right-rail gọn / bottom-bar ngang).
- Progress: thanh bottom kéo được, thumb 44pt. Kéo → pause tạm, `seekBy`/`currentTime` debounce, nhả → resume nếu trước đó playing. `timeUpdateEventInterval=0.5` khi hiện, `0` khi ẩn. Progress bar là memo child, không re-render cả page mỗi tick (giống VF5).
- `duration` lấy từ `player.duration`; label `durationMs` backend nếu có, thiếu thì ẩn label nhưng scrub vẫn chạy.
- HLS seek có thể lệch: `seekTolerance` default (seek chính xác); nếu scrub giật trên mạng yếu thì cho phép `seekBy` thô cho double-tap, giữ `currentTime` chính xác cho scrub.

**Xong khi**

- [ ] Rebuild dev-client mới chạy được xoay; dev-client cũ không crash (fallback portrait + banner).
- [ ] Xoay 20 lần liên tục không restart player, không mất tiếng, không lệch overlay (notch/Dynamic Island/gesture bar).
- [ ] Kéo seek 50 lần trên 4G yếu không kẹt, không loop buffering.
- [ ] Ảnh light/dark + 360/390/430pt cả 2 chiều.

**Rủi ro**: `app.config.ts` đang `orientation: portrait` toàn app — chỉ unlock trong reels, không đổi global. Android JS pause khi fullscreen native (giống note `VideoView.exitFullscreen`) — reels không dùng native fullscreen, chỉ layout xoay, tránh bug này.

---

## 7. R4 — Overlay engagement (reuse entity, không làm mới)

**Tạo**
```text
src/features/reels/components/reels-overlay.tsx
src/features/reels/components/__tests__/reels-overlay.test.tsx
```

**Sửa**
```text
src/features/reels/components/reels-page.tsx   # gắn overlay
```

**Contract**

- Layout theo spec §6.1: top progress + mute + `...`; right-rail like/comment/share/save; bottom avatar+follow/caption/hashtag/music.
- Mọi action qua canonical: like `likePost(qc)`, comment mở bottom-sheet reuse `postComments` query, share `PostShareButton`, save `SaveButton`, follow `userRelationship`. Không tự `setQueryData` ở feature (`rg setQueryData src/features/reels` = 0).
- Caption 2 dòng + "xem thêm"; hashtag/mention tappable qua `hrefs` (feature-owned, entity không import router).
- Tap avatar → profile; nút follow inline (optimistic như like, rollback khi fail).
- Giữ `testID`: `reels-like-<id>`, `reels-comment-<id>`, `reels-share-<id>`, `reels-save-<id>`, `reels-follow-<id>`, `reels-more-<id>`.

**Xong khi**

- [ ] Like ở reels → feed/detail/profile cùng đổi (canonical test).
- [ ] Comment sheet mở từ reels đọc đúng post, gửi được, không tạo query riêng.
- [ ] Maestro `comments/save-share/follow` liên quan pass.

---

## 8. R5 — Moderation + view-count (đủ điều kiện ship store)

**Tạo**
```text
src/features/reels/components/reels-more-sheet.tsx
```

**Sửa**
```text
src/shared/api/endpoints.ts        # postView(id) nếu R0 chưa thêm
src/features/reels/analytics.ts   # thêm reel_view/skip/hide/report/block
src/features/reels/components/reels-page.tsx
```

**Contract**

- `...` sheet: Report / Block / Mute / Hide + Save. Hide → filter local `hiddenIds` như `FeedList`, không refetch. Block/mute → `removePostEverywhere` + toast.
- 18+/RESTRICTED nhạy cảm → blur + opt-in mỗi item. Nhạc bản quyền tắt tiếng → banner "muted due to copyright", vẫn cho xem hình (nếu backend có flag; thiếu thì bỏ qua, không fake).
- View-count: beacon khi `isActive && watchMs>=2000`, mỗi `(postId, session)` tối đa 1 lần. `POST /posts/:id/view {durationMs}` (đề xuất). Thiếu backend → ẩn số, mock 200 trong test, không chặn UI.
- Không log caption/PII. 429 view-beacon → drop im lặng, không retry ồn.

**Xong khi**

- [ ] Test: hide lọc local; block/mute xóa khắp list; view-beacon debounce đúng 1 lần.
- [ ] Không phát sinh query per-row khi mở overlay (cache-only như PF5.2).

---

## 9. R6 — Resilience: expiry timer + retry + background (copy VF6 sang pager)

**Sửa**
```text
src/features/reels/components/reels-page.tsx
src/entities/post/ui/post-video.tsx        # chỉ nếu cần share timer (giữ API, không đổi feed)
src/entities/post/cache.ts                 # chỉ nếu cần helper view-count cache (tránh nếu được)
```

**Contract**

- Expiry: tính `msUntilExpiry = expiresAt - now - 5p`; nếu `0 < ms < 10p` thì `setTimeout(refresh)` 1 lần qua `refreshPostVideo` (giống VF6). Hủy timer khi unmount/URL đổi/activeIndex đổi.
- Retry: phân biệt `expired` (refresh qua cache) vs `playerFailed` (remount tối đa 2 lần rồi giữ nút Retry `video-retry-<id>` + `logger.warn`). Không auto-loop.
- Background/blur → pause + reset `playbackRate=1`. Foreground/focus → resume nếu `!userPaused && !playerFailed && !expired`.
- `staysActiveInBackground=false`, không bật `supportsBackgroundPlayback` (giữ quyết định `with-video-composer`: export/upload stop khi background).

**Xong khi**

- [ ] Test: timer refresh đúng 1 lần trước expiry; retry quá 2 lần không remount nữa.
- [ ] Airplane giữa lúc xem → Retry thủ công; tắt airplane → play được.

---

## 10. R7 — Staging + device + E2E + cleanup

**Sửa**
```text
e2e/flows/reels.yaml                        # tạo mới: open tab → swipe 3 → like → comment → x2 → seek → rotate → background
src/shared/api/mock-handlers.ts             # khớp contract final nếu backend đổi
docs/spec/reels.md                          # PR docs riêng cập nhật contract final sau staging
```

**Contract**

- Staging: reels PUBLIC + RESTRICTED thật, signed URL hết hạn thật, HLS segment thật, `durationMs`/`view` thật nếu backend có.
- Device matrix: iPhone 15 Pro + iPhone 12/13 + Pixel 8a + máy 4GB; iOS + Android; light/dark; 360/390/430pt; portrait + landscape; WiFi + 4G yếu; pin yếu.
- Kill/resume: background giữa pager, giữa x2, giữa seek, giữa beacon.
- Cleanup: `rg "BigBuckBunny|reels coming soon|Reels coming soon" src/features/reels` = 0; `rg "setQueryData" src/features/reels` = 0; `rg "expo-haptics" src/entities src/features` = 0.
- Cập nhật spec `Approved v1.0` ở PR docs riêng (không gộp với PR code).

**Gate (DoD)**

- [ ] Pager dọc mượt, 1 active duy nhất, ≤3 player, không phát 2 tiếng
- [ ] Tap/double/long-press x2/seek/xoay không xung đột
- [ ] Like/comment/share/save/follow đồng bộ feed/detail/reels
- [ ] View-count không spam, moderation đủ report/block/mute/hide
- [ ] Không crash sau 20+ reels, không hết native player
- [ ] `typecheck/lint/test/boundaries/tokens/contract:verify` xanh

---

## 11. Verify chung (mỗi PR)

```bash
pnpm typecheck
pnpm lint
pnpm test -- --ci
pnpm lint:boundaries
pnpm check:tokens

# boundary greps
rg "setQueryData" src/features/reels          # = 0 (chỉ entities/post/cache.ts)
rg "from '@/features/feed" src/features/reels # = 0 (cấm import feed)
rg "expo-haptics" src/entities src/features   # = 0 (chỉ shared/*)
rg "react-native-video" src                   # = 0 (chỉ expo-video)
```

Device QA ghi vào PR: light/dark, 360/390/430pt, portrait+landscape, PUBLIC+RESTRICTED, expiry, offline, background/blur, TalkBack/VoiceOver, reduce motion.

---

## 12. Trạng thái

| Mục | Trạng thái | Size | Ghi chú |
|---|---|---|---|
| R0 — Contract + mock + active-index | [x] | S | Không UI, backend TBD — mock `/api/feed/reels` + view beacon |
| R1 — Pager + player lifecycle | [x] | M | Nền, cần R0 — pager dọc, 1 active, poster-only xa |
| R2 — Gesture tap/double/x2 | [x] | M | Cần R1, pure state machine + haptics |
| R3 — Seek + landscape + orientation | [x] | L | `expo-screen-orientation@~57.0.3`, scrub + `contain` landscape |
| R4 — Overlay engagement | [x] | M | Right-rail + bottom info + comment sheet (reuse entity) |
| R5 — Moderation + view-count | [x] | M | More-sheet report/block/mute/hide + beacon 2s/session |
| R6 — Resilience expiry/retry | [x] | S | `lib/reels-resilience` + `staysActiveInBackground=false` |
| R7 — Staging/device/e2e + cleanup | [x] | M | `e2e/flows/reels.yaml`; device matrix + spec Approved còn lại manual |

---

## Phụ lục A — File map đầy đủ

```text
R0  src/features/reels/queries/use-reels-feed.ts
    src/features/reels/hooks/use-reels-active-index.ts
    src/shared/api/endpoints.ts (reelsFeed, postView)
    src/shared/query/query-keys.ts (reelsFeed)
R1  src/features/reels/components/reels-pager.tsx
    src/features/reels/components/reels-page.tsx
    src/features/reels/components/reels-skeleton.tsx
    src/features/reels/screens/reels-screen.tsx
R2  src/features/reels/lib/reels-gesture.ts
R3  expo-screen-orientation (mới) + reels-screen orientation lock
    src/features/reels/components/reels-overlay.tsx (progress seek — có thể stub ở R3, hoàn thiện ở R4)
R4  src/features/reels/components/reels-overlay.tsx (full)
R5  src/features/reels/components/reels-more-sheet.tsx
    src/features/reels/analytics.ts
R6  timer/retry trong reels-page (reuse cache.ts)
R7  e2e/flows/reels.yaml
```
