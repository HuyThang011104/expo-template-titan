# Plan Settings — Chuẩn MXH + Native Adaptive (Full)

> Scope: `src/features/settings` + routes `src/app/(shared)/settings/*`.
> Quyết định đã chốt với owner (2026-11-17): **full chuẩn MXH**, **mock-first ở mobile**, **adaptive iOS + Android**, **tách Appearance riêng**.
> File này là kế hoạch thi công, không thay đổi quyết định trong `docs/design-system.md` và `schedule/ui-implementation-plan.md`. Mỗi mục `S*` = **1 PR độc lập**.
> Tuân thủ Titan contracts trong `AGENTS.md`: routes thin, features → entities/shared một chiều, CNG, EAS Update cho JS-only.

## 0. Hiện trạng (đối chiếu code, 2026-11-17)

| Hạng mục | File | Trạng thái thật |
|---|---|---|
| Hub | `features/settings/screens/settings-screen.tsx:18-60` | Chỉ 3 rows (Notifications/Privacy/Account), 1 `SettingsGroup`, không search, không profile header, không leading icon |
| Notifications | `screens/notif-settings-screen.tsx:26-52` | 5 toggles `like/follow/comment/mention/message`, `PrefToggleRow` + `Switch` mặc định, lỗi inline |
| Privacy | `screens/privacy-settings-screen.tsx:32-120` | 3 nhóm `messageAudience/postVisibility/tagAudience`, `AudienceOptionGroup` radio custom `Pressable + Icon check`, lock cả group khi pending |
| Account | `screens/account-settings-screen.tsx:535-580` | 7 sections dồn 1 `ScrollView` dài (password/sessions/language/theme/export/deactivate/delete), language/theme đặt sai chỗ |
| Components | `components/settings-group.tsx`, `pref-toggle-row.tsx`, `audience-option-group.tsx` | `Card + Divider` thủ công, không phải inset-grouped native; `Switch` chưa tint/haptic; radio chưa phải native checkmark trailing |
| Routes | `app/(shared)/settings/_layout.tsx:20-29` + `index/account/notifications/privacy.tsx` | Stack + `headerOptions`, thin glue đúng chuẩn — giữ |
| Entities | `entities/account`, `entities/user` (`useMe/useUpdatePrivacy`), `entities/notification` | Đủ cho hiện tại; thiếu block/mute/2fa/quiet-hours/storage/appearance |
| Native | `header-options.ts`, `screen.tsx`, `list-item.tsx` | Có factory + `Screen header` + `ListItem`; settings chưa dùng `large title`, `headerSearchBarOptions`, SF Symbols leading, haptics |

Kết luận: logic mutation/optimistic/inline-retry đã tốt. Thiếu là **IA + coverage tính năng + native adaptive**.

## 1. Nguyên tắc thi công

1. **Mock-first:** mọi tính năng mới chạy được bằng mock/MSW + TanStack optimistic như hiện tại. Không đọc, không sửa `backend-university`.
2. **Routes thin:** `app/(shared)/settings/*` chỉ glue `import { XScreen } from "@/features/settings"`. Không component/hook/API trong `app/`.
3. **Một chiều:** `settings` không import feature khác. Concept dùng 2 nơi → đẩy xuống `entities/` hoặc `shared/`. Public import duy nhất là `@/features/settings`.
4. **Không đổi `testID` hiện có** (`settings-row-*`, `notif-pref-*`, `privacy-*`, `account-*`). Thêm mới theo cùng prefix. Đổi route/testID → sửa `e2e/flows/*.yaml` cùng PR.
5. **JS-only ưu tiên:** dùng `expo-symbols`, `expo-haptics` (đã có). Không thêm native lib → đi EAS Update, không rebuild.
6. Mỗi PR xanh: `pnpm typecheck`, `pnpm lint`, `pnpm exec eslint .`, `pnpm test -- --ci`, `pnpm check:tokens`. PR UI có ảnh light + dark 360–430pt, iOS + Android.

## 2. IA mục tiêu (full chuẩn MXH)

```text
Settings (search + profile header card)
├── Account
│   ├── Edit profile (link sang modal hiện có, không duplicate form)
│   ├── Personal info (mock: name, username, email, phone, birthday, gender)
│   ├── Password & Security: change password (có) + 2FA (mới mock) + sessions (có, polish) + login alerts (mới mock)
│   ├── Account status / verification badge (mock)
│   └── Deactivate (có) / Delete 2-step (có, UI destructive chuẩn)
├── Privacy
│   ├── Private account toggle (mới)
│   ├── message/post/tag (có, giữ)
│   ├── mentionAudience + story/reels default (mới mock)
│   ├── Blocked / Muted + Follow requests link (mới mock list + unblock/unmute)
│   └── Sensitive content filter (mới mock)
├── Notifications
│   ├── Push master (mới) + 5 prefs cũ
│   ├── Thêm keys: follow_request, reels, live (mới mock)
│   └── Quiet mode schedule {enabled,start,end} + in-app preview toggle (mới mock)
├── Appearance (tách riêng — đã chốt)
│   ├── Theme system/light/dark (chuyển từ Account, giữ `useThemePreference`)
│   ├── Language vi/en (chuyển từ Account, giữ `useLocale`)
│   └── Font size, Bold text, Reduce motion (mới, local-only)
├── Data & Storage
│   ├── Autoplay, HD upload, Data saver (mới, local + sync mock)
│   ├── Storage usage + Clear cache (mới mock)
│   └── Export JSON (có, giữ `useExportMyData`)
├── Support & Legal
│   ├── Help center, Report a problem (link `report` modal / external-link mock)
│   ├── Terms, Privacy policy, Community guidelines, Open source licenses (static + version)
│   └── App version row + Rate app
└── Log out (section riêng, destructive, confirm native Alert)
```

## 3. Chuẩn native adaptive (1 codebase)

**iOS (chuẩn Settings + Instagram):**
- Stack `headerLargeTitleEnabled` cho hub, sub-screen title thường.
- `headerSearchBarOptions` lọc settings ở hub.
- List inset-grouped: section `radius lg`, `surface` + `border`, footer hint `caption`.
- Leading icon: SF Symbols qua `expo-symbols` (`name={{ ios, android, web }}`), nền squircle màu theo nhóm (xanh/lá/cam/đỏ như iOS Settings).
- Trailing: `chevronRight` / `Badge` count / value text (`Vietnamese`, `System`) / native `Switch`.
- Radio: checkmark trailing (thay `●` hiện tại), disabled khi pending 1 row.
- Haptic light khi toggle/select, medium khi destructive confirm. Destructive qua native `Alert`.

**Android (Material3):**
- Headline small, list tonal, leading Material Symbols, `Switch` M3, edge-to-edge, predictive back giữ nguyên.
- Search: M3 `SearchBar` trong content (không dùng iOS header search).

**Shared implementation:**
- `Platform.select` cho radius/padding/icon-bg, còn lại chung `ListItem` + tokens.
- Settings ít rows → `ScrollView + SettingsSection`, không FlashList.
- Copy EN toàn settings (đã EN ở P3.7), thêm vi qua `shared/i18n` khi chọn language.

## 4. Kiến trúc thay đổi (giữ Titan)

```text
src/features/settings/
├── index.ts                    # mở rộng public exports, vẫn cấm deep import
├── analytics.ts                # thêm events per screen/section
├── hooks/
│   └── use-settings-search.ts  # filter local theo IA §2 (mới)
├── components/                 # adaptive primitives (mới + nâng cấp)
│   ├── settings-section.tsx    # thay settings-group.tsx (giữ re-export compat)
│   ├── settings-row.tsx        # icon + title + subtitle + trailing (mới)
│   ├── settings-toggle-row.tsx # nâng cấp pref-toggle-row (tint + haptic + 1-row lock)
│   ├── settings-radio-group.tsx# nâng cấp audience-option-group (checkmark trailing)
│   ├── settings-search-bar.tsx # iOS header search wrapper + Android M3 bar (mới)
│   ├── settings-profile-card.tsx # avatar + name + View profile (mới)
│   └── settings-footer.tsx     # version + legal hint (mới)
└── screens/
    ├── settings-screen.tsx     # rewrite hub theo IA §2 + search (S1)
    ├── account-*.tsx           # tách: account-overview + password-security + personal-info (S2)
    ├── privacy-*.tsx           # mở rộng private/block/mute/sensitive (S3)
    ├── notif-*.tsx             # mở rộng keys + quiet mode (S4)
    ├── appearance-screen.tsx   # theme + language + font/motion (S5, mới)
    ├── storage-screen.tsx      # autoplay/HD/saver/usage/clear/export (S6, mới)
    └── support-screen.tsx      # help/report/legal/version/rate (S7, mới)

src/entities/ (concept dùng chung → xuống đây, không nằm trong feature)
├── block/      # useBlocks/useBlockUser/useUnblock (mới mock)
├── mute/       # hoặc gộp vào block nếu backend gộp (mới mock)
├── security/   # useTwoFactor {status, enable, confirm, disable} (mới mock)
└── mở rộng hiện có: user.privacySettings += isPrivate/mentionAudience/storyAudience/sensitiveFilter;
    notification prefs += push_master/follow_request/reels/live/quiet_hours/preview

src/shared/
├── ui: không thêm lib; dùng Icon/Switch/ListItem/Card/Text hiện có
└── i18n: thêm keys settings.* cho vi/en khi tách Appearance
```

Routes thêm (thin glue, cùng pattern `_layout.tsx` hiện tại):
`settings/appearance.tsx`, `settings/storage.tsx`, `settings/support.tsx`, `settings/account/security.tsx`, `settings/privacy/blocked.tsx`.

## 5. Contract đề xuất cho backend (mobile mock trước)

> Không đọc `backend-university`. Khi backend sẵn, cần các endpoint sau (tên gợi ý, mobile đã mock đúng shape):

```text
PATCH /users/me/privacy
  += { isPrivate: boolean, mentionAudience: everyone|following|none,
       storyAudience: everyone|followers|close_friends, sensitiveFilter: allow|limit|hide }

GET /blocks, POST /blocks/:userId, DELETE /blocks/:userId
GET /mutes, POST /mutes/:userId, DELETE /mutes/:userId

GET/PUT /notif-prefs
  += { push_master, follow_request, reels, live: boolean,
       quiet_hours: { enabled: boolean, start: "22:00", end: "07:00" },
       preview_in_app: boolean }

POST /auth/2fa/enable | POST /auth/2fa/confirm {code} | POST /auth/2fa/disable
GET /auth/login-alerts, PUT /auth/login-alerts {enabled}
GET /auth/sessions (có), DELETE /auth/sessions/:id (có)

PUT /users/me/preferences
  { theme, locale, fontScale, boldText, reduceMotion, autoplay, hdUpload, dataSaver }

GET /storage/usage -> { cacheMB, mediaMB, totalMB }
DELETE /cache
POST /users/me/export (có), POST /users/me/deactivate (có), DELETE /users/me (có)
GET /legal/{terms,privacy,guidelines}, GET /help/articles, POST /reports
```

Local-only (không cần backend): theme/locale/font/bold/reduce-motion/autoplay/HD/dataSaver (SecureStore/AsyncStorage + sync `preferences` khi có).

## 6. Kế hoạch PR (mỗi S = 1 PR)

### S0 — Primitives adaptive
- **Tạo:** `settings-section.tsx`, `settings-row.tsx`, `settings-footer.tsx`; nâng cấp `pref-toggle-row` (tint + haptic), `audience-option-group` (checkmark trailing).
- **Contract:** `SettingsRow = { icon: IconName, title, subtitle?, trailing?: chevron|badge|value|switch|check, onPress?, testID }`; pending lock 1 row, không lock cả group; `accessibilityRole/label` đầy đủ.
- **Xong khi:** Design Lab hoặc story settings render light/dark iOS+Android; test toggle/radio; `check:tokens` pass.
- **Verify:** `pnpm typecheck && pnpm lint && pnpm test -- --ci`; ảnh 360–430pt.

### S1 — Hub IA mới + search + profile card
- **Sửa:** `settings-screen.tsx` rewrite theo IA §2 (7 groups + logout riêng), `hooks/use-settings-search.ts`, route `index.tsx` glue + `headerLargeTitleEnabled` + search options, `components/settings-profile-card.tsx`, `settings-search-bar.tsx`.
- **Giữ:** mọi `testID` cũ (`settings-row-notifications/privacy/account`), hrefs cũ.
- **Xong khi:** search lọc đúng 7 nhóm; tap row đi đúng route cũ; profile card → edit-profile; logout confirm native.
- **Verify:** Maestro settings flow cũ pass; back-stack `Account → Settings → Profile` đúng.

### S2 — Account Center
- **Tách:** `account-overview-screen.tsx` + `password-security-screen.tsx` (mới) + `personal-info-screen.tsx` (mock). Giữ `PasswordSection/SessionsSection/Deactivate/Delete` logic, chỉ đổi vỏ native + destructive `Alert`.
- **Mới mock:** `entities/security` 2FA (qr/code mock), login alerts toggle.
- **Xong khi:** change password/sessions/deactivate/delete vẫn pass test cũ; 2FA enable→confirm→disable mock chạy offline.

### S3 — Privacy mở rộng
- **Sửa:** `privacy-settings-screen.tsx` + `entities/user` privacySettings (thêm 4 fields §4).
- **Mới:** `entities/block|mute` mock + `privacy/blocked-screen.tsx` (list + unblock/unmute + empty state).
- **Contract:** PATCH partial, optimistic + rollback per-row như hiện tại; block user → invalidate feed/profile lists.
- **Xong khi:** private toggle + mention/story/sensitive lưu được; blocked list add/remove đúng.

### S4 — Notifications mở rộng
- **Sửa:** `notif-settings-screen.tsx` + `entities/notification` (thêm 5 keys + quiet_hours + preview + push_master).
- **Mới:** quiet schedule picker (start/end mock, không cần native date lib — dùng preset slots).
- **Contract:** push_master off → disable granular UI (giữ values); toggle per-row rollback.
- **Xong khi:** 11 rows + quiet mode lưu mock; inbox invalidate khi kill kind (giữ behavior cũ).

### S5 — Appearance riêng (đã chốt tách)
- **Tạo:** `appearance-screen.tsx` + route `settings/appearance.tsx`. Chuyển `LanguageSection/ThemeSection` từ Account sang, thêm font size/bold/reduce-motion (local).
- **Xong khi:** đổi theme/language ở Appearance phản ánh toàn app; Account không còn 2 sections này (xóa + redirect nếu deep link cũ).

### S6 — Data & Storage
- **Tạo:** `storage-screen.tsx` + route; `entities/storage` mock (`useStorageUsage/useClearCache`).
- **Chuyển:** `ExportSection` từ Account sang đây.
- **Xong khi:** usage hiển thị mock MB; clear cache về 0; export JSON giữ behavior cũ.

### S7 — Support & Legal + version
- **Tạo:** `support-screen.tsx` + route; static legal links (external-link mock), version row từ `expo-constants`, rate app (mock `Linking`).
- **Xong khi:** mở legal/help không crash offline (fallback inline); version đúng `app.config`.

### S8 — QA + cleanup
- Xóa `settings-group.tsx` cũ sau khi `rg` hết usage (giữ re-export compat đến hết S7).
- `rg "fontSize|fontWeight" src/features/settings` = 0 (tokens only).
- A11y sweep: touch 44pt, role/state, VoiceOver/TalkBack order; reduce-motion; dark contrast.
- Cập nhật `e2e/flows/settings*.yaml` cho IA mới; device QA matrix iOS+Android light/dark.

## 7. Verify chung mỗi PR

```bash
pnpm typecheck
pnpm lint
pnpm exec eslint .
pnpm test -- --ci
pnpm check:tokens

# boundary greps
pnpm lint:boundaries
rg "from '@/features/settings/components" src/app     # = 0 (chỉ import từ index)
rg "setQueryData" src/features/settings                # = 0 (chỉ entity cache)
```

Device: light/dark, 360–430pt, iOS + Android; deep link `/settings`, `/settings/notifications`, `/settings/privacy`, `/settings/account`, `/settings/appearance`; back không history → về hub; logout → về sign-in không crash.

## 8. Rủi ro & quyết định mở

| # | Vấn đề | Đề xuất | Cần owner chốt khi implement |
|---|---|---|---|
| R1 | Quiet hours picker cần native lib? | Dùng preset slots (21:00–07:00, 22:00–06:00, custom HH:MM text) — không thêm lib | OK nếu không cần wheel picker native |
| R2 | Block/mute gộp hay tách entity? | Tách `block`/`mute` mock, gộp khi backend chốt schema | Chốt ở S3 |
| R3 | 2FA QR thật hay mock? | Mock code `123456` + secret hiển thị, thay bằng BE sau | Đã chốt mock-first |
| R4 | Search iOS header vs Android bar diverged | Wrapper `SettingsSearchBar` che khác biệt, cùng `useSettingsSearch` | Theo adaptive §3 |
| R5 | Copy VI đầy đủ? | S5 mới thêm vi keys; trước đó giữ EN như P3.7 | Cần dịch thuật khi có backend CMS |

## 9. Trạng thái

| Mục | Trạng thái | Ghi chú |
|---|---|---|
| S0 — Primitives adaptive | [x] | `settings-section/row/footer` + `pref-toggle-row` tint/haptic + `audience-option-group` checkmark/per-row pending; typecheck/lint/test (9 pass)/check-tokens/boundaries xanh |
| S1 — Hub + search + profile card | [x] | Hub 6 groups + profile card + search + logout Alert + large title; 1 flow test; typecheck/lint/test (10 pass)/check-tokens/boundaries xanh. Env note: ≥3 full-screen mount trong 1 file gãy act-scope React 19 → flow test single-render, search trước navigation presses |
| S2 — Account Center | [x] | Nested `account/` stack (overview/security/sessions/personal-info); sections tách thành components; 2FA mock (code 123456) + login alerts qua `entities/security` + mock-handlers + queryKeys/endpoints; personal-info mock hook; hub rows personal-info/security đi route thật; 18/18 tests xanh (1 render/file, act() cho state commits, nav haptic cuối flow) |
| S3 — Privacy mở rộng | [x] | Private toggle + mention/story/sensitive (entity mở rộng 4 fields, mock PATCH + gating); `entities/block|mute` mock lists (`GET /blocks`, `GET /mutes`) + `privacy/blocked.tsx` (unblock/unmute + empty state); nested `privacy/` stack; hub row đi route thật; typecheck/lint/test (S3 suites xanh)/check-tokens/boundaries xanh |
| S4 — Notifications mở rộng | [x] | Push master + 8 activity toggles (5 cũ giữ testID + follow-request/reels/live) + quiet hours (`{enabled,start,end}` preset slots) + in-app preview; entity prefs mở rộng 5 boolean + `quietHours`, PATCH partial/optimistic/rollback, quiet save không invalidate inbox; mock handler validate time HH:MM; screen 11 rows, master off disable granular (giữ values); typecheck/lint/test (S4 suites xanh)/check-tokens/boundaries xanh |
| S5 — Appearance riêng | [x] | Route `/settings/appearance` + screen (theme/language chuyển từ Account sang shared contexts → phản ánh toàn app, không restart) + font size/bold text/reduce motion local-only (kv, `AppearancePreferencesProvider`, `Text` scale 0.9/1/1.15 + weight 700); Account xóa 2 sections (không deep link cũ — sections nằm inline trong overview); hub row đi route thật; typecheck/lint/test (S5 suites + settings/ui 95 pass)/check-tokens/boundaries xanh |
| S6 — Data & Storage | [x] | Route `/settings/storage` + screen (autoplay never/wifi/always + HD upload + data saver qua `entities/storage` mới: GET/PUT `/storage/preferences` partial/optimistic/rollback, mock validate enum/boolean + 400; usage GET `/storage/usage` mock ~128.4 MB + POST `/storage/clear` zero cache; `ExportSection` chuyển từ Account sang đây, giữ `account-export-*` testIDs + behavior; hub row đi route thật; typecheck/lint/test (S6 suites + settings/api 15 suites/43 pass)/check-tokens/boundaries xanh |
| S7 — Support & Legal | [x] | Route `/settings/support` + screen (Help: help center/report + contact `mailto:`; Legal: terms/privacy/guidelines/licenses; About: version từ `expo-constants` = `app.config.ts` + rate qua `Linking` store URL); browser `openBrowserAsync` try/catch + `useIsOffline` → fallback inline summary, không crash offline; hub row đi route thật; typecheck/lint/test (S7 suite + settings 12 suites/20 pass)/check-tokens/boundaries xanh |
| S8 — QA + cleanup | [x] | Xóa `settings-group.tsx` + re-export compat (0 usage); `fontSize:/fontWeight:` = 0 trong `features/settings` (check:tokens strict xanh); a11y: radio rows `minHeight 44`, ListItem 56 + role/state/labels sẵn có, `PressableScale` tôn trọng S5 reduce-motion pref (test mới); 4 flows `e2e/flows/settings*.yaml` cho IA mới + wired vào CI Android/iOS; full suite 154/156 — 2 fail `entities/post/ui` là pre-existing (fail y hệt ở baseline S4, act-scope `@expo/ui` BottomSheet, không liên quan settings); typecheck/lint/boundaries/tokens xanh |

> Owner xác nhận file này → bắt đầu S0. Không code settings trước khi tick duyệt.
