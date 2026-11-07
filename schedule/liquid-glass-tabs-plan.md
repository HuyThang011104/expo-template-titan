# Plan — Liquid Glass Bottom Tabs (`expo-liquid-glass-view`)

> Spec liên quan: `docs/design-system.md` (D5 đang chốt NativeTabs), `docs/feel-spec.md`, `AGENTS.md`.
> File này là kế hoạch thi công: chia PR, thứ tự phụ thuộc, file chạm, cách verify, trạng thái.
> Khi code khác spec, ghi quyết định ở §0 và sửa spec ở PR riêng — không sửa spec trong PR feature.

| Trường | Giá trị |
|---|---|
| Trạng thái | Draft — chờ duyệt để bắt đầu P0 |
| Ngày | 2026-11-07 |
| Phạm vi | `src/app/(app)/_layout.tsx`, `src/shared/ui/navigation/**`, `src/shared/ui/screen.tsx`, `src/shared/ui/list.tsx`, các list trong `features`, `package.json` |
| Liên quan | `docs/design-system.md` D5, `docs/feel-spec.md` F2/F4, `AGENTS.md` |
| Nền tảng | Expo SDK 57, RN 0.86.3, React 19.2.3, New Architecture, expo-router 57, Reanimated 4.5.1 |
| Thư viện | `expo-liquid-glass-view@0.1.11` (iOS), `expo-blur` (Android/web fallback) |
| Ước lượng | ~4.5 ngày công (1 dev) + thời gian chờ EAS build iOS |

## Trạng thái thi công

| Phase | Trạng thái | Ghi chú |
|---|---|---|
| P0 | Done | Android EAS build `22ed5a9f-d2e9-4e32-9472-6956d3f7c4a8` finished; iOS build không nằm trong phạm vi yêu cầu |
| P1 | Done | Headless tabs + bar; commit `8fc883a` |
| P2 | Done | `GlassSurface` iOS (`expo-liquid-glass-view`) + Android (`expo-blur`) + web/solid fallback |
| P3 | Done | `TabBarInsetProvider`; inset cho `Screen`, `AppList`, feed, inbox, search; auto-hide giữ ở P1 |
| P4 | Done | Reduce Transparency + Reduce Motion; `accessibilityRole="tablist"`; dark/light tint |
| P5 | Done (automated) | 13 test navigation pass; Android JS export pass; QA thiết bị thật chờ EAS/dev build |

> P1 deviations: `GlassTabItem` thêm `segment` để xác định tab active bằng `useSegments` (vì cả 4 group index đều resolve về `/`); component được import trực tiếp từ `src/shared/ui/navigation/**` thay vì barrel để tránh kéo `expo-router/ui` vào mọi test UI.

---

## 0. Quyết định đã chốt

| # | Quyết định | Giá trị | Hệ quả |
|---|---|---|---|
| D1 | Thư viện glass | `expo-liquid-glass-view` | iOS 26 dùng `UIGlassEffect`; iOS 16.4–25 dùng Metal renderer; Android/web render plain view |
| D2 | Điều hướng | Bỏ `NativeTabs`, dùng `Tabs/TabSlot/TabList` của `expo-router/ui` | Route vẫn thin; auth gate ở root `Stack.Protected` không đổi |
| D3 | Hình dạng bar | **Sát đáy, full-width**, bo 2 góc trên | Không margin ngang, `bottom: 0`; safe area nằm trong bar |
| D4 | Số slot | **5 slot** giữ như hiện tại | Home, Search, Create, Inbox, Profile |
| D5 | Create | Nút giữa, `router.push("/composer")` | Route `(create)` giữ cho URL `/create`, không nằm trong TabList |
| D6 | Auto-hide | **Ẩn ở màn con** | Chỉ hiện ở `/`, `/search`, `/inbox`, `/profile` |
| D7 | Inset | Context `TabBarInsetProvider` | `Screen` đã lo bottom safe area; inset chỉ cộng thêm chiều cao content của bar |
| D8 | Glass instance | **Một** `LiquidGlassView` cho cả bar | Không đặt glass trong từng tab |
| D9 | Fallback | `expo-blur` trên Android; `View` trên web | File platform riêng, không import native module iOS trên Android/web |
| D10 | A11y | Reduce Transparency → nền đặc; role `tab` | Bắt buộc trước khi merge |
| D11 | Spec D5 | Sẽ đổi "NativeTabs" → "headless tabs + glass bar" | Sửa `docs/design-system.md` ở PR riêng sau khi code xong |

---

## 1. Hiện trạng code (đối chiếu 2026-11-07)

| Hạng mục | Hiện tại | Việc cần làm |
|---|---|---|
| Bottom bar | `NativeTabs` tại `src/app/(app)/_layout.tsx:26` | Thay bằng headless Tabs + `GlassTabBar` |
| Badge | `useInbox().unreadCount` truyền vào `NativeTabs.Trigger.Badge` | Truyền prop `inboxBadge` xuống bar |
| Auth gate | `Stack.Protected` tại `src/app/_layout.tsx:43` | Không đổi |
| Routes | `(home)`, `(search)`, `(create)`, `(inbox)`, `(profile)` | Giữ nguyên; map href `/`, `/search`, `/create`, `/inbox`, `/profile` |
| Icon | `Icon` + `iconMap` (`src/shared/ui/icons`) | Dùng lại `home`, `search`, `plus`, `inbox`, `profile` |
| Theme | `useTheme()` + token màu/spacing/radius | Dùng token, không hardcode |
| Gesture root | Đã có `GestureHandlerRootView` tại `src/app-providers.tsx:93` | Không cần thêm |
| Lists | `FeedList`, `ConversationList`, `ProfilePostsList`, `MessageList`, `SearchScreen` | Thêm bottom inset |
| `Screen` | SafeAreaView edges có `bottom` | Thêm inset cho `scroll` |
| Test | jest-expo, `src/__tests__` | Thêm mock native + test bar |
| iOS build | Windows không build được iOS | Dùng EAS dev build hoặc Mac |

---

## 2. Thứ tự & phụ thuộc

```text
P0 Preflight (build lib trên SDK 57)
  └─ P1 Khung tabs + bar (headless Tabs)
       ├─ P2 Glass surface iOS + fallback Android/web
       │    └─ P3 Inset + auto-hide màn con
       │         └─ P4 A11y + polish (haptic, dark/light)
       └─ P5 Test + QA thiết bị
```

- P0 là **cổng chặn**: nếu `expo-liquid-glass-view` không build được trên SDK 57, dừng và chọn fallback (xem §7).
- P1 và P2 có thể làm song song sau khi P0 xong, nhưng P1 nên merge trước để có khung chạy được với fallback đơn giản.
- Không merge P2 trước P1.

---

## 3. Kế hoạch theo PR

### P0 — Preflight & dependency (0.5 ngày)

**Mục tiêu:** xác minh `expo-liquid-glass-view@0.1.11` chạy được với Expo SDK 57 / RN 0.86.

Việc làm:
1. Tạo nhánh `feat/liquid-glass-tabs`.
2. Cài:
   ```powershell
   pnpm expo install expo-liquid-glass-view expo-blur
   ```
3. Kiểm tra metadata:
   ```powershell
   Get-Content node_modules/expo-liquid-glass-view/expo-module.config.json
   Get-Content node_modules/expo-liquid-glass-view/ios/*.podspec
   Get-Content node_modules/expo-liquid-glass-view/package.json
   ```
   Xác nhận: platforms, deployment target, có `app.plugin.js` không, peer deps.
4. `pnpm prebuild --clean` và build Android local:
   ```powershell
   pnpm android
   ```
5. Build iOS dev qua EAS:
   ```powershell
   pnpm eas:ios:dev
   ```
6. Ghi kết quả vào PR description: build OK/fail, iOS version, lỗi pod/New Arch nếu có.

**Done khi:** cài xong, không lỗi autolinking, ít nhất một iOS dev build cài được lên máy thật.

**Nếu fail:** xem §7 — không patch native trong PR này.

---

### P1 — Headless tabs + khung bar (1 ngày)

**Mục tiêu:** thay `NativeTabs` bằng `expo-router/ui`, bar hiển thị với nền tạm (solid), điều hướng và badge hoạt động.

Việc làm:
1. Tạo `src/shared/ui/navigation/glass-tab-bar.types.ts`:
   ```ts
   import type { Href } from "expo-router";
   import type { IconName } from "@/shared/ui/icons";

   export type GlassTabItem = {
     name: string;
     href: Href;
     label: string;
     icon: IconName;
   };
   ```
2. Tạo `glass-tab-bar.tsx`:
   - `TabTrigger asChild` cho 4 tab thật; chèn `CreateButton` ở index 2.
   - Active suy ra từ `usePathname()`; so khớp chính xác cho root, `startsWith` cho nested.
   - `onLayout` lấy width; pill width = `width / 5`.
   - Reanimated `useSharedValue` + `withSpring` cho pill.
   - Haptics `impactAsync(Light)` khi đổi tab.
   - Badge inbox đặt absolute trên icon Inbox.
3. Tạo `glass-tab-button.tsx`: `Pressable` + `Icon` + `Text`, nhận `active`, `badge`, forward props từ `TabTrigger`.
4. Thay `src/app/(app)/_layout.tsx`:
   ```tsx
   <TabBarInsetProvider enabled={showBar}>
     <Tabs>
       <TabSlot style={{ height: "100%" }} />
       {showBar ? (
         <TabList asChild>
           <GlassTabBar
             items={TABS}
             inboxBadge={badge}
             onCreate={() => router.push("/composer")}
           />
         </TabList>
       ) : null}
     </Tabs>
   </TabBarInsetProvider>
   ```
5. `showBar = TAB_ROOTS.has(pathname)` với `TAB_ROOTS = new Set(["/", "/search", "/inbox", "/profile"])`.
6. Export `GlassTabBar` + types qua `src/shared/ui/index.ts`.
7. Nền tạm: `View` màu `theme.color.surface` + border top.

**Done khi:** 5 slot đúng, chuyển tab được, Create mở composer, badge đúng, bar ẩn ở `/inbox/chats/*`, typecheck/lint xanh.

**Ghi chú kiến trúc:** `src/shared/ui` không được import `src/features`. Vì vậy badge được truyền từ layout (nơi được phép import feature) xuống bar; không gọi `useInbox()` trong shared UI.

---

### P2 — Glass surface iOS + fallback (1 ngày)

**Mục tiêu:** thay nền tạm bằng `LiquidGlassView` trên iOS; Android dùng `BlurView`; web dùng `View`.

File:
```
src/shared/ui/navigation/
  glass-surface.ios.tsx
  glass-surface.android.tsx
  glass-surface.web.tsx
```

`glass-surface.ios.tsx`:
```tsx
import { LiquidGlassView } from "expo-liquid-glass-view";

<LiquidGlassView
  renderer="auto"
  variant="regular"
  cornerStyle="continuous"
  cornerRadius={{ topLeft: 28, topRight: 28, bottomLeft: 0, bottomRight: 0 }}
  tint={theme.name === "dark" ? "rgba(18,18,20,0.55)" : "rgba(255,255,255,0.35)"}
  metal={{
    blurRadius: 8,
    captureQuality: 0.5,
    refraction: { amount: 28, width: 18, height: 18 },
    dispersion: { amount: 4 },
    highlight: { intensity: 0.35, angle: 135 },
    border: { width: 0.5, opacity: 0.25 },
  }}
  onRendererChange={(renderer) => logGlassRenderer(renderer)}
  style={StyleSheet.absoluteFill}
>
  {children}
</LiquidGlassView>
```

Quy tắc:
- Chỉ một instance cho cả bar.
- `blurRadius` thấp, `captureQuality: 0.5` để giảm chi phí capture.
- `refraction.amount` là núm chính để tăng/giảm "chất kính".
- `onRendererChange` chỉ log ở `__DEV__` hoặc analytics không PII; QA dùng để xác nhận `native`/`metal`.
- Không dùng `interactive` để tránh xung đột touch với tab buttons.

`glass-surface.android.tsx`: `BlurView` (`expo-blur`) + overlay tint + border, cùng API props.
`glass-surface.web.tsx`: `View` bán trong suốt + border.

**Done khi:** iOS 26 hiện glass native; iOS 18 hiện Metal; Android hiện blur; không crash; bar nhìn đúng ở light/dark.

---

### P3 — Inset + auto-hide (0.5 ngày)

**Mục tiêu:** không che item cuối; bar biến mất ở màn con và nội dung chiếm lại không gian.

File:
- `src/shared/ui/navigation/tab-bar-inset.tsx`
- `src/shared/ui/screen.tsx`
- `src/shared/ui/list.tsx`
- `src/features/feed/components/feed-list.tsx`
- `src/features/chat/components/conversation-list.tsx`
- `src/features/profile/components/profile-posts-list.tsx`
- `src/features/search/screens/search-screen.tsx`
- `src/features/chat/components/message-list.tsx`

Thiết kế:
- `TabBarInsetProvider` nhận `enabled: boolean`; value = `enabled ? BAR_CONTENT_HEIGHT : 0`.
- Lý do chỉ cộng `BAR_CONTENT_HEIGHT`: `Screen` (và các màn có safe area) đã xử lý bottom inset; bar sát đáy nên phần safe area nằm dưới content row.
- Danh sách/ScrollView cộng `paddingBottom: inset` vào `contentContainerStyle`.
- Khi `enabled` đổi, inset đổi theo; không animate inset ở v1 (tránh layout jump phức tạp).

**Done khi:** item cuối scroll tới được; màn con không còn khoảng trống thừa; quay lại tab root bar xuất hiện lại đúng.

---

### P4 — A11y + polish (0.5 ngày)

- `accessibilityRole="tab"`, `accessibilityState={{ selected }}`, `accessibilityLabel`.
- `AccessibilityInfo.isReduceTransparencyEnabled()` + listener → `solid` surface.
- Reduce Motion: tắt spring, dùng `withTiming` ngắn hoặc bỏ animation.
- Dark/light: tint, icon, pill, badge lấy từ token.
- Haptic chỉ trên iOS/Android, bọc try/catch, tôn trọng Reduce Motion nếu cần.
- (Optional) double-tap tab active → scroll-to-top; nếu làm, tách PR riêng.

**Done khi:** VoiceOver đọc đúng; Reduce Transparency cho nền đặc; không hardcode màu.

---

### P5 — Test & QA thiết bị (1 ngày)

**Automated**
- `src/shared/ui/navigation/__tests__/glass-tab-bar.test.tsx`:
  - mock `expo-liquid-glass-view` và `expo-blur`;
  - test `isTabRoot` cho `/`, `/search`, `/inbox`, `/profile`, `/inbox/chats/1`;
  - test active index;
  - test `Create` gọi `router.push("/composer")` (mock router);
  - test badge `99+`.
- Chạy:
  ```powershell
  pnpm typecheck
  pnpm lint
  pnpm test
  ```

**Manual matrix**

| Nền tảng | Kỳ vọng |
|---|---|
| iOS 26 (device) | `onRendererChange = native`; bar trong suốt, khúc xạ, không giật |
| iOS 18 (device) | `onRendererChange = metal`; blur + viền khúc xạ; scroll feed ảnh/video không crash |
| Android | `BlurView` hiển thị; không lỗi import native module |
| Web | Nền bán trong suốt; không crash |
| Reduce Transparency | Nền đặc, chữ tương phản |
| Deep link `/inbox/chats/1` | Bar ẩn; back về `/inbox` bar hiện |
| Logout/login | Auth gate root vẫn đúng |
| Feed video | Glass không đen/không nhấp nháy |

**Done khi:** bảng trên pass; không có lỗi mới trong Sentry ở luồng tab.

---

## 4. File manifest

### Tạo mới
```
src/shared/ui/navigation/glass-tab-bar.tsx
src/shared/ui/navigation/glass-tab-bar.types.ts
src/shared/ui/navigation/glass-tab-button.tsx
src/shared/ui/navigation/glass-surface.ios.tsx
src/shared/ui/navigation/glass-surface.android.tsx
src/shared/ui/navigation/glass-surface.web.tsx
src/shared/ui/navigation/tab-bar-inset.tsx
src/shared/ui/navigation/__tests__/glass-tab-bar.test.tsx
```

### Sửa
```
package.json
src/app/(app)/_layout.tsx
src/shared/ui/index.ts
src/shared/ui/screen.tsx
src/shared/ui/list.tsx
src/features/feed/components/feed-list.tsx
src/features/chat/components/conversation-list.tsx
src/features/chat/components/message-list.tsx
src/features/profile/components/profile-posts-list.tsx
src/features/search/screens/search-screen.tsx
```

### Không sửa
```
src/app/_layout.tsx            # auth gate
src/app/(app)/(home)/_layout.tsx
src/app/(app)/(search)/_layout.tsx
src/app/(app)/(inbox)/_layout.tsx
src/app/(app)/(profile)/_layout.tsx
src/app/(app)/(create)/_layout.tsx
```

### Follow-up (PR riêng)
```
docs/design-system.md          # D5: NativeTabs -> headless + glass bar
docs/feel-spec.md              # nếu cần cập nhật anatomy tab bar
```

---

## 5. Chi tiết kỹ thuật

### 5.1 Route mapping

| Slot | Route | Href | Trigger |
|---|---|---|---|
| Home | `(home)/index` | `/` | `TabTrigger name="home"` |
| Search | `(search)/index` | `/search` | `TabTrigger name="search"` |
| Create | `(create)/create` | `/create` | `Pressable` → `/composer` |
| Inbox | `(inbox)/index` | `/inbox` | `TabTrigger name="inbox"` |
| Profile | `(profile)/index` | `/profile` | `TabTrigger name="profile"` |

### 5.2 Auto-hide

```ts
const TAB_ROOTS = new Set(["/", "/search", "/inbox", "/profile"]);
const showBar = TAB_ROOTS.has(pathname);
```

- `/inbox/chats`, `/inbox/chats/:id`, `/create` → ẩn.
- Bar unmount khi ẩn (đơn giản, tiết kiệm GPU). Nếu sau này cần giữ trigger state, chuyển sang translate + `pointerEvents="none"` ở PR riêng.

### 5.3 Bar layout (sát đáy)

```
host:   position absolute, left 0, right 0, bottom 0
surface: bo trên 28, dưới 0, full width
row:    height 60, 5 slot bằng nhau, paddingBottom = insets.bottom
```

- `BAR_CONTENT_HEIGHT = 60`.
- Tổng chiều cao thực tế = 60 + `insets.bottom`.
- Nếu muốn đổi sang floating pill sau: chỉ sửa `left/right/bottom` + `cornerRadius` trong `glass-tab-bar.styles`, không đổi logic.

### 5.4 Inset

```ts
const value = enabled ? BAR_CONTENT_HEIGHT : 0;
```

- `Screen` đã có bottom safe area → chỉ cộng chiều cao content.
- Với list không nằm trong `Screen`, dùng `useSafeAreaInsets()` riêng nếu cần.

### 5.5 Fallback platform

| Platform | Component |
|---|---|
| iOS | `LiquidGlassView` (`renderer="auto"`) |
| Android | `BlurView` + tint |
| Web | `View` bán trong suốt |

Không import `expo-liquid-glass-view` trong file dùng chung; chỉ import trong `glass-surface.ios.tsx`.

### 5.6 Test mock

```ts
jest.mock("expo-liquid-glass-view", () => ({
  LiquidGlassView: ({ children }: { children: React.ReactNode }) => children,
  LiquidGlassContainer: ({ children }: { children: React.ReactNode }) => children,
  supportsNativeGlass: false,
}));

jest.mock("expo-blur", () => ({
  BlurView: ({ children }: { children: React.ReactNode }) => children,
}));
```

---

## 6. Tiêu chí nghiệm thu

- [ ] P0: dev build iOS cài được trên máy thật; Android build xanh.
- [ ] iOS 26: `onRendererChange = native`; bar là UIGlassEffect thật.
- [ ] iOS 18: `onRendererChange = metal`; thấy blur + khúc xạ viền.
- [ ] Android/web: fallback hiển thị, không lỗi import.
- [ ] Đủ 5 slot; Create mở composer; badge inbox đúng; `99+`.
- [ ] Bar chỉ hiện ở 4 root routes; ẩn ở màn con.
- [ ] Không che item cuối của feed, inbox, profile, search.
- [ ] VoiceOver đọc đúng tab/selected; Reduce Transparency → nền đặc.
- [ ] Light/dark đúng token, không hardcode màu.
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm test` xanh.
- [ ] Không có regression ở auth gate, deep link, logout/login.
- [ ] Không có lỗi Sentry mới ở luồng tab trong 1 ngày staging.

---

## 7. Rủi ro & rollback

| Rủi ro | Mức | Xử lý |
|---|---|---|
| `expo-liquid-glass-view` build cho SDK 56, lỗi pod/New Arch trên 57 | Cao | P0 chặn. Nếu fail: thử `react-native-glass-lens` (Metal iOS, AGSL Android) hoặc fallback `BlurView` + giữ NativeTabs |
| Metal capture không bắt được video/camera layer | Trung bình | Test feed video; nếu đen, giảm `captureQuality`, hoặc chỉ dùng blur ở màn có video |
| Capture mỗi frame gây pin/GPU | Trung bình | 1 instance, `captureQuality 0.5`, `blurRadius 8`; đo Instruments; tắt khi Reduce Transparency |
| Mất native minimize / bottom accessory / scroll-to-top | Thấp | Chấp nhận v1; làm scroll-to-top ở PR sau nếu cần |
| Auto-hide làm mất state trigger | Thấp | Tabs state nằm ở `Tabs`; nếu có vấn đề, chuyển sang translate thay vì unmount |
| Windows không test iOS | Cao | EAS dev build; QA trên iOS 18 + 26 |
| App Store | Thấp | Metal/public API; không dùng private CA filter |

**Rollback:** revert `src/app/(app)/_layout.tsx` về `NativeTabs`; các file mới để nguyên hoặc xóa trong PR revert. Không cần feature flag v1.

---

## 8. Ngoài phạm vi (follow-up)

- Minimize bar khi scroll (`onScrollDown`).
- Double-tap tab active → scroll-to-top.
- Morph icon thật (Lottie/Rive/Skia) — hiện chỉ scale/fade.
- Refraction trên Android (AGSL) — hiện chỉ `BlurView`.
- Bottom accessory (mini player) — không có trong headless bar v1.
- Sửa `docs/design-system.md` D5 và `docs/feel-spec.md` nếu cần.

---

## 9. Lịch triển khai đề xuất

| Ngày | Công việc | Output |
|---|---|---|
| D1 sáng | P0 preflight, cài lib, prebuild | Build Android + EAS iOS dev |
| D1 chiều | P1 headless tabs + bar solid | Bar chạy, điều hướng, badge |
| D2 sáng | P2 glass iOS + fallback | Glass thật trên iOS 18/26, blur Android |
| D2 chiều | P3 inset + auto-hide | Không che nội dung, ẩn màn con |
| D3 sáng | P4 a11y + polish | Reduce Transparency, dark/light |
| D3 chiều | P5 test + QA | Bảng QA pass, PR ready |
| D4 | Buffer EAS/QA thiết bị | Merge |

> Thời gian chờ EAS build/queue không tính trong ước lượng ngày công.
