# Plan Video Composer — Backend-first (plan duy nhất)

> **Nguồn sự thật:** `openapi/openapi.json` (contract sinh từ gateway) + `backend-university/docs/spec/{media-domain-spec,CONTENT,feed-domain-spec}.md` + code đã landed.
> **Gap đã đóng:** `backend-university/schedule/refactor/video-contract-gaps-plan.md` (R0 đã chốt G1–G8). Mọi contract dưới đây là **final**, không còn open question; nếu backend đổi, cập nhật file này trước khi code.
> **Plan này thay thế toàn bộ** `schedule/f7b-video-backend-plan.md` (đã xóa) và nội dung cũ của `schedule/video-composer-plan.md`. Không tồn tại plan video thứ hai. Mọi PR video đọc plan này trước khi code.
> Mỗi mục `P*.x` = 1 PR độc lập. Không gộp 2 mục vào một PR.
> **Điều kiện backend:** `backend-university/schedule/refactor/video-contract-gaps-plan.md` R0 (spec) + R6 (OpenAPI) phải xong trước P0; P1 cần R4 (429), P2 cần R3 (school/cover/idempotency), P3 cần R2 (status/visibility) **+ R2b (feed hydrate thật)**, P4 cần R1+R3.

| Trường | Giá trị |
|---|---|
| Trạng thái | Active — gaps đã đóng (backend R0); implement P0–P5 |
| Ngày | 2026-11-10 |
| Phạm vi | Toàn bộ video còn lại: contract alignment, upload, cover, publish, feed playback, migration code cũ, test/device gate |
| Không làm lại | Editor/trim/overlay/audio/draft/export local đã landed (VC0–VC3, VC5) |
| Liên quan | `docs/spec/video-composer.md` (sẽ cập nhật theo plan này), `architecture.md`, `AGENTS.md` |
| Nền tảng | Expo SDK 57, RN 0.86.3, React 19.2.3, New Architecture, dev build, iOS 16.4+, Android API 28+ |
| Không hỗ trợ | Web, Expo Go, simulator/emulator là môi trường nghiệm thu |

---

## 0. Đã landed (giữ lịch sử, không làm lại)

| Nhóm | Trạng thái thật |
|---|---|
| VC0 — Native foundation | Skia/WebGPU/engine pin, patch verify, `MediaPipeline` v2 (`getVideoMetadata`, `generateThumbnail`), capability gate — landed |
| VC1.1–VC1.6 — Capture → export | Camera, library, validate source, trim 100ms, cover point, composition silent, export 1080×1920 H.264, cover JPEG, storage guard — landed |
| VC2 — Overlay | Model normalized, draw function chung preview/export, text/sticker/draw, undo/redo, fit — landed |
| VC3 — Audio | Catalog bundled, copy vào draft, music/voice, export multi-track sau gate — landed (audio gate thiết bị chưa chạy) |
| VC4 — Publish | **Đã code nhưng SAI contract backend** (multipart `/uploads?kind=video`, body `{body, mediaIds, video{...}}`, cover upload riêng). Sẽ bị thay ở P2/P4 |
| VC5 — Hardening | A11y, i18n, analytics, logger redact, kill switch, perf code — landed; device gates chưa chạy |
| Feed video | Mock 16:9 MP4 `{kind,url}` + `Post.video` metadata; **chưa có HLS/status/signed URL** |
| Community/PAGE | Backend Community BC chưa có (stub fail-closed) → **v1 video chỉ `ownerType=USER`**; PAGE là spec-only, mobile không làm. |

Quyết định: **không giữ song song code path cũ**. P0–P4 thay thế các phần liên quan; test cũ của contract sai bị xóa/viết lại trong cùng PR.

---

## 1. Contract backend (đọc từ `openapi/openapi.json`, không đoán)

### 1.1 Envelope + base path

- Mọi response thành công bọc envelope:
  ```json
  { "success": true, "statusCode": 201, "path": "...", "timestamp": "...", "data": { } }
  ```
- Client hiện tại **không unwrap** `data` (`src/shared/api/client.ts`), nên schema post/feed đang đọc sai shape. P0 sửa.
- Path thật (prefix `/api`):
  - Media: `/api/media/*`
  - Content: `/api/content/posts`, `/api/content/posts/{postId}`
  - Feed: `/api/feed/home-main`, `/api/feed/home-following`, `/api/feed/home-official`, `/api/feed/timeline`
- `endpoints.ts` hiện tại dùng `/posts`, `/feed/home`, `/uploads` — **stale**, P0 sửa.

### 1.2 Media — video

| Bước | Method + path | Request | Response `data` | Ghi chú |
|---|---|---|---|---|
| Init | `POST /api/media/videos/init` | `{ mimeType, schoolId? }` | `{ mediaId: UUID, status: "PENDING", streamUid, uploadUrl, expiresAt }` | 201; rate **10/h/user**; 429 `MEDIA.RATE_LIMITED`; `maxDurationSeconds=90` enforce bởi Stream/webhook (`openapi.json:6032-6094, 13498-13531`) |
| Upload bytes | `PUT <uploadUrl>` | binary MP4 | — | URL pre-signed của Stream; **không** đi qua `client`, không cần Bearer; TTL 30 phút |
| Notify | `POST /api/media/videos/{id}/notify-uploaded` | — | `{ mediaId, status: "PROCESSING", changed }` | Owner-gated; 200 (`openapi.json:6096-6157, 13552-13575`) |
| Poll | `GET /api/media/{id}` | — | `{ mediaId, type, status, visibility, ownerId, displayUrl }` | `status ∈ PENDING/PROCESSING/READY/FAILED/SOFT_DELETED` (`openapi.json:6295-6357, 13653-13860`) |

- `displayUrl` (video) — union nullable:
  ```json
  { "kind": "video-public", "mediaId": "...", "visibility": "PUBLIC",
    "playbackUrl": "...m3u8", "thumbnailUrl": "..." }

  { "kind": "video-restricted", "mediaId": "...", "visibility": "RESTRICTED",
    "playbackUrl": "...m3u8?token=...", "thumbnailUrl": "...", "expiresAt": "ISO" }
  ```
- `displayUrl = null` khi asset chưa `READY` hoặc không resolve được.
- Mobile **không gửi `schoolId`** cho video init; backend lấy từ auth/actor.
- `attach` (`POST /api/media/{id}/attach`) là **server-to-server**: Content backend tự gọi khi đính media vào draft/publish (`media-domain-spec.md:158-169`, `CONTENT.md:596-609`). **Mobile không gọi attach**, không gọi `/api/internal/*`.
- Orphan: `READY` + `attached_at IS NULL` sau 24h bị soft-delete. Upload xong mà không tạo post → media tự dọn; không cần client cleanup.

### 1.3 Media — ảnh (cover)

| Bước | Method + path | Request | Response `data` |
|---|---|---|---|
| Presign | `POST /api/media/images/presign` | `{ mimeType, ownerType, ownerId, schoolId? }` | `{ mediaId: UUID, status: "PENDING", uploadUrl, headers, expiresAt }` |
| Upload | `PUT <uploadUrl>` + `headers` | binary JPEG | — |
| Confirm | `POST /api/media/{id}/confirm` | — | `{ mediaId, status: "READY", sizeBytes, changed }` |

- Ảnh ≤ 10MB, TTL presign 10 phút, verify magic bytes (`media-domain-spec.md:137-145, 249, A1`).
- `headers` từ presign **phải** gửi kèm khi PUT.
- Mobile **không gửi `schoolId`** cho image presign; chỉ gửi `mimeType`, `ownerType:"USER"`, `ownerId`.

### 1.4 Content — tạo post

`CreatePostRequestDto` (**final** sau backend R0):

```json
{
  "ownerType": "USER",
  "ownerId": "<session userId>",
  "visibilityScope": "PUBLIC",
  "visibilityRefId": null,
  "content": "caption or null",
  "mediaIds": ["<video media UUID>"],
  "coverMediaId": "<cover media UUID | omitted>",
  "clientRequestId": "<draft.clientPostId>",
  "poll": null,
  "publishImmediately": true
}
```

- Required: `ownerType`, `ownerId`, `visibilityScope`.
- `schoolId` **optional**: mobile **bỏ hẳn**; backend tự derive cho `USER` qua Academic. Chỉ `PAGE` mới cần, nhưng v1 PAGE chưa mở.
- `coverMediaId` optional: chỉ gửi khi user chọn cover **và** post có đúng 1 media; v1 chỉ `USER`. Không gửi = Stream thumbnail.
- `clientRequestId` optional nhưng **luôn gửi** = `draft.clientPostId`; backend unique `(actorId, clientRequestId)`, replay trả `postId` cũ.
- `additionalProperties: false` → **không được gửi** `body`, `video`, `durationMs`, `width`, `height`, `hasAudio`, `Idempotency-Key`.
- Response 201: `data = { postId }` (`PostIdResponseDto`), **không** trả full post. Muốn hydrate phải `GET /api/content/posts/{postId}`.
- Feed/detail trả `PostResponseDto` (`openapi.json:12646-13014`):
  - `content` thay cho `body`
  - `actorId` thay cho `authorId`
  - `media[] = { mediaId, displayOrder, status, visibility, displayUrl }` — `status`/`visibility` **nullable** khi Media outage; `displayUrl` nullable
  - `reactionCount` thay cho `likeCount`; **không có `likedByMe`**
  - `visibilityScope`, `status`, `createdAt`, ...
  - **không nhúng `author`**; feed item = `PostResponseDto`, author resolve riêng qua `GET /api/users/{actorId}` (xem §4.2).

### 1.5 Giới hạn/lifecycle backend

- Video ≤ **90 giây** (A2); mobile export ≤ 60s nên thoả.
- Rate **10 video/giờ**, **20 ảnh/giờ**; 429 kèm `metadata.retryAfterSeconds` + header `Retry-After` (backend R4).
- Signed URL TTL: ảnh 15 phút, video **6 giờ** (A8); cover của video RESTRICTED ký **6h** và dùng chung `expiresAt` với video.
- Soft delete → purge sau 30 ngày; cover được Content xoá cùng draft (backend lưu trên `PostMedia`).
- Không transcode cắt/crop nội dung; Stream encode ABR/HLS và sinh thumbnail mặc định.
- HLS: token trên manifest bao segment; không cần token riêng cho segment (verify staging P5).

---

## 2. Quyết định sản phẩm đã chốt

| # | Quyết định | Hệ quả kỹ thuật |
|---|---|---|
| P1 | **Cover: hỗ trợ cả 2.** Default = backend/Stream tự sinh; user có thể chọn frame. | Mobile không bắt buộc chọn cover; nếu chọn mới upload ảnh + gửi `coverMediaId`. Backend đã có (G1). v1 chỉ `USER`, đúng 1 media; không chặn publish khi user bỏ qua. |
| P2 | **Aspect ratio: frontend sở hữu trải nghiệm; backend chuẩn hoá/phân phối, KHÔNG crop 9:16.** | Mobile luôn export 1080×1920; feed render khung 9:16 + `contentFit="cover"`. Không yêu cầu backend trả `width/height`; không gửi metadata đó khi tạo post. |
| P3 | Upload **thẳng Stream** (init → PUT → notify → poll), phát **HLS**. | Bỏ multipart 100MB, bỏ MP4 + Range, bỏ "server không transcode". |
| P4 | Không auto-retry upload byte lớn; Retry là hành động user. | `PUT` fail → giữ draft; nếu `uploadUrl` hết hạn thì init lại. |
| P5 | Publish online-only, không outbox video. | Giữ hành vi hiện tại. |
| P6 | URL hết hạn = refetch post, không tự gia hạn token. | Chỉ `entities/post/cache.ts` invalidate query; không nối chuỗi token. |
| P7 | Product là video dọc: mọi video post render **9:16**. | Bỏ phụ thuộc `Post.video.width/height`; legacy không có displayUrl → fallback sạch. |
| P8 | Mobile **không** gọi `attach`, không gọi `resolve-urls`. | Attach do Content backend làm khi tạo/publish post. |
| P9 | Idempotency dùng **`clientRequestId`** trong body (không dùng header `Idempotency-Key`). | Backend unique `(actorId, clientRequestId)`; retry cùng key trả post cũ `changed=false`. |
| P10 | Feed item = **`PostResponseDto`**, không có `author`. | Mobile resolve author qua `GET /api/users/{actorId}` + cache; không mở batch endpoint ở v1. |

---

## 3. Backend gaps đã đóng (final — không còn open question)

Nguồn: `backend-university/schedule/refactor/video-contract-gaps-plan.md` (R0). Mobile chỉ cần bám bảng dưới.

| # | Backend đã chốt | Mobile làm gì |
|---|---|---|
| G1 | `coverMediaId` optional trong create post; Media lưu `thumbnail_media_id`; cover mặc định Stream; cover RESTRICTED TTL 6h; v1 chỉ USER, đúng 1 media | P4: upload ảnh (presign→PUT→confirm) chỉ khi user chọn; gửi `coverMediaId`; bỏ qua được |
| G2 | `PostResponseDto.media[]` có `status`/`visibility` (nullable) + `displayUrl`; feed item = `PostResponseDto`; **không author** | P0/P3: parse status/visibility; author resolve qua `/users/{actorId}` |
| G3 | Không thêm error code; client dùng `expiresAt` + 1 lần refetch khi player lỗi | P3: `isVideoUrlExpired` + Retry thủ công, không auto-loop |
| G4 | Token trên manifest bao segment; verify staging | P5: verify RESTRICTED HLS trên device |
| G5 | `schoolId` optional; backend derive `USER` qua Academic | P2: **không gửi** `schoolId` |
| G6 | Path `/api/...`, envelope `{data}`, `PostResponseDto` mapping | P0: sửa `endpoints.ts`, unwrap `data`, parse post/feed |
| G7 | `clientRequestId` optional trong body; unique `(actorId, clientRequestId)`; replay `changed=false` | P2: gửi `draft.clientPostId`; retry cùng key |
| G8 | 429 có `metadata.retryAfterSeconds` + header `Retry-After` | P1: hiển thị thời gian chờ, disable Post |

**Nguyên tắc:** không còn gap chưa chốt. Nếu staging phát hiện lệch, dừng code, cập nhật backend plan/spec trước — không tự bịa contract.

---

## 4. Data model đích (mobile)

### 4.1 Media + post

```ts
export type MediaStatus =
  | "PENDING" | "PROCESSING" | "READY" | "FAILED" | "SOFT_DELETED";

export type VideoDisplayUrl =
  | { kind: "video-public"; mediaId: string; visibility: "PUBLIC";
      playbackUrl: string; thumbnailUrl: string }
  | { kind: "video-restricted"; mediaId: string; visibility: "RESTRICTED";
      playbackUrl: string; thumbnailUrl: string; expiresAt: string };

export type ImageDisplayUrl =
  | { kind: "image-public"; mediaId: string; visibility: "PUBLIC";
      basePath: string; thumbnail: string; original: string }
  | { kind: "image-restricted"; mediaId: string; visibility: "RESTRICTED";
      url: string; expiresAt: string };

export type PostMedia =
  | { kind: "image"; mediaId: string; displayUrl: ImageDisplayUrl | null;
      status: MediaStatus | null; visibility: "PUBLIC" | "RESTRICTED" | null;
      /** derived for existing image UI */ url: string | null }
  | { kind: "video"; mediaId: string; displayUrl: VideoDisplayUrl | null;
      status: MediaStatus | null; visibility: "PUBLIC" | "RESTRICTED" | null;
      playbackUrl: string | null; thumbnailUrl: string | null;
      expiresAt: string | null };

export type Post = {
  id: string;
  authorId: string;        // = PostResponseDto.actorId
  body: string;            // = content ?? ""
  media: PostMedia[];
  likeCount: number;       // = reactionCount ?? 0
  likedByMe: boolean;      // = false until reactions contract exposes viewer state
  visibilityScope: "PUBLIC" | "SCHOOL" | "FACULTY" | "MAJOR" | "COHORT" | "CLASS";
  createdAt: string;
};
```

- **Xóa `Post.video`** và `src/entities/post/video.ts` metadata type `{durationMs,width,height,thumbnailUrl,hasAudio}` (không có trong contract).
- Giữ helper `postVideoAspectRatio()` nhưng trả hằng `9 / 16` cho video (P7); legacy/ảnh dùng 16:9 nếu cần.
- Ảnh: map `displayUrl.thumbnail`/`original` → `url` để UI ảnh hiện tại không vỡ; video: **không** giữ `url` MP4.

### 4.2 Parse

- `parseEnvelope(data)` → `data` hoặc `null` + `logger.warn`.
- `mediaDisplayUrlSchema` union 4 nhánh; `nullable`.
- `postSchema` theo `PostResponseDto`:
  - `content` nullable → `body`
  - `actorId` → `authorId`
  - `media[].displayUrl`
  - `reactionCount` → `likeCount`
  - `likedByMe` default `false`
  - bỏ `video` khỏi schema
- **Feed item = `PostResponseDto`** (không wrapper `{ post, author }`). `parseFeedWireItem` → `parsePost(item)`; bỏ `FeedWireItem.author`.
- Author: `usePostAuthor(authorId)` đổi từ "chỉ đọc cache" sang **fetch `GET /api/users/{actorId}`** (structural, không import entity user), cache theo `queryKeys.user`. Không có batch endpoint v1.
- `PostAuthor` định nghĩa local `{ id, handle, displayName, avatarUrl }` (không lấy từ `FeedWireItem` sau khi bỏ wrapper).
- Hỏng 1 media → degrade media đó, **không** làm mất cả post, vì PROCESSING/FAILED hợp lệ; `status/visibility` null khi Media outage.
- `likedByMe`: backend không trả; giữ `false` (ngoài phạm vi video, xử lý ở plan reactions).

---

## 5. Luồng upload → publish

### 5.1 State machine

```text
exporting
  -> export_ready
  -> [cover?] presign -> PUT R2 -> confirm           (optional, P1)
  -> init_video (POST /api/media/videos/init)
  -> uploading (PUT uploadUrl, progress)
  -> notifying (POST .../notify-uploaded) -> PROCESSING
  -> processing (GET /api/media/{id} poll)
       READY   -> creating_post
       FAILED  -> failed (VIDEO_TOO_LONG | ENCODE_ERROR | ...)
       timeout -> failed (PROCESSING_TIMEOUT)
  -> creating_post (POST /api/content/posts, publishImmediately=true)
  -> hydrating (GET /api/content/posts/{postId})
  -> posted
```

- `export_ready` stale nếu `draft.updatedAt > export.createdAt` → export lại trước khi upload.
- Poll: 2s → 3s → 5s; timeout 5 phút; dừng khi unmount/background.
- Progress UI: export 0–90 (đã có), upload 90–97 (từ `expo-file-system`), processing 97–99, post 99–100.
- Giữ `expo-keep-awake` đến khi posted/failed.
- Background/lock: abort `PUT`/poll, giữ draft, "Continue when you return". Không chạy nền.

### 5.2 Bước chi tiết

1. **Export** đã có (VC1.6/VC3.3). `exportPath` MP4 1080×1920.
2. **Cover (optional P1):**
   - User không chọn → bỏ qua hoàn toàn; backend dùng Stream thumbnail.
   - User chọn → `PMT image`:
     - `POST /api/media/images/presign { mimeType:"image/jpeg", ownerType:"USER", ownerId }` (không gửi `schoolId`)
     - `PUT uploadUrl` + `headers`
     - `POST /api/media/{id}/confirm`
     - giữ `coverMediaId`.
   - v1 cover chỉ cho `USER` + đúng 1 media; không hỗ trợ PAGE.
3. **Init video:** `POST /api/media/videos/init { mimeType:"video/mp4" }` (không gửi `schoolId`).
   - 429 → `RATE_LIMITED`; đọc `metadata.retryAfterSeconds`/`Retry-After` để hiển thị; không auto-retry.
   - Lưu `{ mediaId, uploadUrl, expiresAt }` vào draft (resume được).
4. **Upload bytes:** `PUT uploadUrl` với `exportPath`.
   - Dùng API upload của `expo-file-system` SDK 57 (verify docs trước khi code; ưu tiên API có progress + `PUT`).
   - Không gửi Bearer vào URL Stream.
   - Fail: giữ draft. Nếu `now > expiresAt` → init lại (mediaId mới); nếu chưa hết hạn → cho Retry PUT.
5. **Notify:** `POST /api/media/videos/{mediaId}/notify-uploaded`.
   - 404 (owner mismatch/soft-deleted) → chặn, hiện lỗi.
   - Thành công → `PROCESSING`.
6. **Poll:** `GET /api/media/{mediaId}` đến `READY`/`FAILED`.
   - `FAILED` + lý do `VIDEO_TOO_LONG` → yêu cầu trim lại; không tự cắt.
   - `FAILED` khác → "Video failed to process" + Retry (init lại).
   - Timeout → cho Retry poll; **không** upload lại.
7. **Create post:**
   ```json
   {
     "ownerType": "USER",
     "ownerId": "<session userId>",
     "visibilityScope": "PUBLIC",
     "visibilityRefId": null,
     "content": "<caption or null>",
     "mediaIds": ["<videoMediaId>"],
     "coverMediaId": "<coverMediaId | omitted>",
     "clientRequestId": "<draft.clientPostId>",
     "poll": null,
     "publishImmediately": true
   }
   ```
   - **Không gửi `schoolId`**; backend derive cho USER.
   - `coverMediaId`: chỉ gửi khi user chọn cover; bỏ qua = Stream thumbnail.
   - **Luôn gửi `clientRequestId`** = `draft.clientPostId` (thay cho `Idempotency-Key`).
   - Không gửi `body/video/durationMs/width/height/hasAudio`.
8. **Hydrate:** response `{ postId }` → `GET /api/content/posts/{postId}` → `parsePost` → `addCreatedPost`.
   - Nếu hydrate fail: vẫn coi publish thành công (post đã tạo); invalidate feed và hiện post sau.
9. **Thành công:** xóa draft + export + cover local; đóng modal; feed cập nhật canonical cache.
10. **Thất bại:** giữ draft + export; giữ `mediaId` nếu đã READY để Retry chỉ tạo post (không upload lại).

### 5.3 Quy tắc retry

| Điểm fail | Retry làm gì |
|---|---|
| Trước init | init mới |
| PUT fail, URL còn hạn | PUT lại cùng `mediaId`/`uploadUrl` |
| PUT fail, URL hết hạn | init mới → PUT lại |
| Notify fail | gọi lại notify cùng `mediaId` |
| Poll timeout | poll tiếp; không upload lại |
| `FAILED` encode | init mới (user sửa/trim nếu VIDEO_TOO_LONG) |
| Create post fail 5xx/network | Retry create post với cùng `mediaId` + cùng `clientRequestId`; **không** upload lại |
| Create post timeout khi chưa rõ kết quả | Retry cùng `clientRequestId`; backend trả post cũ (`changed=false`) nếu đã tạo |

---

## 6. Feed playback

### 6.1 Map + render

- `PostCard` chọn first media video → `PostVideo` nhận `PostMedia` (không nhận `mediaUrl`).
- Player:
  - `uri = playbackUrl`
  - thêm `contentType: "hls"` cho `expo-video` (iOS) khi URL `.m3u8` hoặc luôn set cho video backend.
  - `posterUrl = thumbnailUrl`
  - khung **9:16** (P7), `contentFit="cover"`.
  - **không bật** `useCaching` (HLS iOS không hỗ trợ).
- 1 video active tại một thời điểm: giữ orchestration F7a; không đổi `feed-list`.

### 6.2 Trạng thái

| Điều kiện | UI |
|---|---|
| `status=READY` + `playbackUrl` | Player bình thường + poster + toggle/mute |
| `status=PENDING/PROCESSING` hoặc `displayUrl=null` | Skeleton 9:16 + "Processing video…" + spinner; không nút play |
| `status=FAILED` | Khung lỗi "Video failed to process"; bài của mình có nút re-upload (wiring P2), bài người khác chỉ lỗi gọn |
| `displayUrl=null` ở feed người khác | Ẩn khung video, giữ body/like |
| Player error | Nút Retry (`video-retry-<id>`) |

- `status`/`visibility` có thể `null` khi Media outage: coi `displayUrl=null` là trạng thái gộp "processing hoặc không khả dụng"; không crash.
- `status=FAILED` chỉ hiện nút re-upload khi là bài của viewer (`isOwnUpload`); bài người khác chỉ lỗi gọn.

### 6.3 Signed URL hết hạn

- `isVideoUrlExpired(post, skewMs=5m)`: chỉ true với `kind=video-restricted` có `expiresAt`.
- Trước khi phát nếu hết hạn: `refreshPostVideo(qc, postId)` → `invalidateQueries(queryKeys.post(postId))` → `fetchPost` lấy URL mới.
- `onError` (403/segment) → hiện Retry; tap mới refetch (không auto-loop).
- Manifest token bao segment (G4); không code segment token riêng. Verify staging P5.
- Cấm tự gia hạn token; cấm gọi Media trực tiếp.

### 6.4 Bảo mật log

- Không log `playbackUrl`/`thumbnailUrl` raw (query `?token=`).
- `logger.ts` redact key `playbackUrl|thumbnailUrl|url` khi có query, hoặc REDACTED.
- Không đưa `streamUid`, `expiresAt + postId` mức info.

---

## 7. Migration file map

### 7.1 Tạo/sửa

```text
P0 — Contract alignment
  SỬA src/shared/api/endpoints.ts              # /api/media/*, /api/content/posts, /api/feed/*
  SỬA src/shared/api/client.ts                 # unwrap envelope {data} (helper dùng chung)
  SỬA src/entities/post/model.ts               # PostMedia union, bỏ Post.video + FeedWireItem.author
  SỬA src/entities/post/video.ts               # thay metadata bằng displayUrl types/helpers
  SỬA src/entities/post/schema.ts              # PostResponseDto mapping + media displayUrl/status/visibility
  SỬA src/entities/post/api.ts                 # feed/user-posts parse PostResponseDto; bỏ parseFeedWireItem
  SỬA src/entities/post/cache.ts               # bỏ hydrateFeedItem author; hydrate post-only
  SỬA src/entities/post/queries.ts             # usePostAuthor fetch /users/{actorId}; useUserPosts post-only
  SỬA src/entities/post/__fixtures__.ts        # fixtures backend-shaped, không author wrapper
  SỬA src/features/feed/queries/use-home-feed.ts # parsePost(item) thay parseFeedWireItem
  SỬA src/features/feed/queries/__tests__/use-home-feed.test.tsx
  SỬA src/entities/post/__tests__/user-posts.test.tsx
  SỬA src/shared/api/mock-handlers.ts          # media init/notify/poll, post {postId}, feed displayUrl
  XÓA type/logic Post.video + createVideoPostInputSchema cũ + FeedWireItem.author

P1 — Upload media client
  SỬA src/shared/media/upload.ts               # xóa uploadVideoMedia multipart; thêm:
                                               #   initVideo, putToUploadUrl, notifyUploaded, getMedia, pollUntilReady
                                               #   presignImage, putImage, confirmImage
  SỬA src/shared/media/index.ts
  TẠO src/shared/media/__tests__/video-pipeline.test.ts
  SỬA src/shared/media/__tests__/upload-video.test.ts  # viết lại
  SỬA src/shared/media/__tests__/upload.test.ts        # ảnh presign→PUT→confirm

P2 — Publish rewrite
  SỬA src/features/video-composer/api/publish.ts        # orchestration mới (P2)
  SỬA src/features/video-composer/api/__tests__/publish.test.ts
  SỬA src/features/video-composer/hooks/use-publish-video.ts  # processing/poll/progress
  SỬA src/features/video-composer/components/publish-step.tsx # cover optional, trạng thái
  SỬA src/features/video-composer/types.ts / lib/draft-schema.ts # cover optional, mediaId/uploadUrl resume
  SỬA src/entities/post/api.ts                          # create returns {postId}; fetchPost envelope
  SỬA src/entities/post/__tests__/schema.test.ts
  SỬA src/entities/post/__tests__/create-cache.test.ts

P3 — Feed playback
  SỬA src/shared/ui/video/video-view.tsx        # contentType hls, onError, no caching
  SỬA src/entities/post/ui/post-video.tsx       # nhận PostMedia, status UI, 9:16, Retry
  SỬA src/entities/post/ui/post-card.tsx        # truyền media object
  SỬA src/entities/post/cache.ts                # isVideoUrlExpired + refreshPostVideo
  SỬA src/shared/observability/logger.ts        # redact playback/thumbnail url
  TẠO src/entities/post/__tests__/video-backend.test.ts
  SỬA src/entities/post/ui/__tests__/post-video.test.tsx

P4 — Cover optional (contract đã có)
  SỬA src/features/video-composer/components/trim-step.tsx / publish-step.tsx
  SỬA src/features/video-composer/api/publish.ts
  SỬA src/entities/post/schema.ts               # coverMediaId optional (USER, 1 media)
  SỬA mock + tests

P5 — Staging/device/e2e
  SỬA e2e/flows/video-composer.yaml, video-feed.yaml
  TẠO e2e/flows/video-upload.yaml (mock state machine)
```

### 7.2 Xóa hẳn (không để code path nửa vời)

- `uploadVideoMedia` multipart + `UploadedVideo` shape cũ.
- `createVideoPostRemote` body `{body, mediaIds, video{...}}`, `createVideoPostInputSchema` cũ.
- `Post.video`/`postVideoSchema` metadata.
- Mock URL MP4 `BigBuckBunny/ForBigger*` cho video post (giữ ảnh).
- Test/spec mô tả `/uploads?kind=video`, Range MP4, "server không transcode".

---

## 8. Thứ tự PR và gate

### P0 — Contract alignment + fixtures (không UI)

**Mục tiêu:** code mobile đọc đúng envelope + path + `displayUrl`; mock giống backend.

**Việc**
1. `endpoints.ts` dùng path `/api/...`; xóa `/uploads`.
2. Helper `unwrapData<T>(payload)`; mọi entity API dùng.
3. `PostMedia` union + schema `displayUrl/status/visibility`; bỏ `Post.video`.
4. Feed/user-posts: item = `PostResponseDto`; bỏ wrapper `{post, author}`; `usePostAuthor` fetch `/users/{actorId}` và cache.
5. Fixtures: 1 PUBLIC READY, 1 RESTRICTED READY (`expiresAt` +6h), 1 PROCESSING (`displayUrl:null`), 1 FAILED (`status=FAILED`), ảnh giữ nguyên; **không** author wrapper.
6. Mock: `/api/media/videos/init`, `notify-uploaded`, `/api/media/{id}`, `/api/content/posts` trả `{postId}`, feed displayUrl.
7. Chốt degrade: 1 media hỏng không làm mất cả post; `status/visibility=null` khi outage.

**Gate:** parse PUBLIC/RESTRICTED/PROCESSING/FAILED/null đúng; ảnh cũ không vỡ; `pnpm typecheck/lint/test` xanh.

### P1 — Upload media client

**Mục tiêu:** có client gọi đúng backend cho video + ảnh cover; mock state machine đầy đủ.

**Việc**
1. `initVideo`, `putToUploadUrl` (progress/abort), `notifyUploaded`, `getMedia`, `pollUntilReady`.
2. `presignImage` → PUT + `headers` → `confirmImage`.
3. Xử lý 429/`VIDEO_TOO_LONG`/404 owner/expired uploadUrl.
4. Không auto-retry PUT; không gửi Bearer lên Stream.
5. Verify API `expo-file-system` SDK 57 (legacy `uploadAsync` vs `File` API) trước khi code.

**Gate:** unit + mock: init→PUT→notify→poll READY; FAILED; 429; uploadUrl hết hạn → init lại.

### P2 — Publish rewrite

**Mục tiêu:** tạo post đúng contract, hydrate đúng, retry không upload lại.

**Việc**
1. Orchestration theo §5; cover optional (USER, đúng 1 media).
2. `ownerType/ownerId/visibilityScope/content/mediaIds/publishImmediately` + optional `coverMediaId` + **`clientRequestId`**; **không gửi `schoolId`** (§1.4).
3. Response `{postId}` → fetchPost → `addCreatedPost`.
4. Retry rules §5.3; retry create post cùng `clientRequestId` (idempotent); không auto-retry upload.
5. Progress UI + background abort + resume draft.
6. Không gọi attach.

**Gate:** mock E2E 200; 429; PROCESSING timeout; post fail 500 → retry không upload lại; không còn request `/uploads`.

### P3 — Feed playback

**Mục tiêu:** phát HLS backend, đúng trạng thái, refresh signed URL.

**Việc**
1. HLS + poster + 9:16 + contentFit cover; tắt cache iOS.
2. Status UI; null xử lý theo G2.
3. `isVideoUrlExpired` + `refreshPostVideo`; Retry thủ công.
4. Redact log.
5. `rg stream_uid src` = 0; `rg setQueryData src/features/feed` = 0.

**Gate:** dev-client phát PUBLIC + RESTRICTED; force-expire → Retry → URL mới; PROCESSING/FAILED/null không vỡ list.

### P4 — Cover optional (contract đã có)

**Mục tiêu:** default system cover; user chọn frame là tuỳ chọn.

**Việc**
1. Trim/Publish: "Use system frame" default; "Choose cover" mở sheet; bỏ chọn được.
2. Chọn → presign/PUT/confirm ảnh; gửi `coverMediaId` khi tạo post (chỉ USER, đúng 1 media).
3. Không chọn → không upload ảnh, không gửi field.
4. Feed/Post hiển thị thumbnail đúng (cover nếu có, TTL 6h khi RESTRICTED).
5. Không bắt buộc chọn; không tăng friction.

**Gate:** publish không chọn cover vẫn thành công; chọn cover → thumbnail = frame đã chọn; không tăng friction (không bắt buộc bước).

### P5 — Staging + device + cleanup

**Mục tiêu:** verify backend thật; xóa tàn dư contract cũ.

**Việc**
1. Staging PUBLIC + RESTRICTED; sample feed thật khớp `PostResponseDto` + `status/visibility` (G2).
2. Device: iOS + Android dev-client; mạng thật; upload 60s.
3. E2E mock full flow; kill/resume ở init/PUT/notify/poll/post.
4. `rg "/uploads|Range|video/mp4.*Range|Post.video|Idempotency-Key" src` → 0 (trừ comment lịch sử).
5. Verify HLS segment (G4) + 403/expiry (G3) trên staging; ghi kết quả.
6. Cập nhật `docs/spec/video-composer.md` theo plan (một PR docs riêng).

**Gate:** DoD §9; không còn code path cũ.

---

## 9. Test và Definition of Done

### 9.1 Unit
- Envelope + `PostResponseDto` mapping; displayUrl union (4 nhánh, null).
- `PostMedia` video status; 9:16 helper; legacy fallback.
- Upload pipeline: init/notify/poll; expired URL; 429; FAILED; abort.
- Publish: body đúng field; không gửi field cấm; `{postId}` → fetchPost; retry rules.
- Cache: `isVideoUrlExpired`, `refreshPostVideo` chỉ invalidate.
- Logger redact signed query.

### 9.2 Component/E2E
- COMPONENT: status UI, poster, Retry, 9:16, cover optional.
- Mock E2E: Create → Video → export stub → init/PUT/notify/poll → post → feed HLS.
- Kill/resume: sau export, sau init, sau PUT, sau notify, sau post.
- Error: 404 owner, 429, VIDEO_TOO_LONG, PROCESSING timeout, 500 create, network drop.

### 9.3 Device
- iPhone 15 Pro + iPhone 12/13 + Pixel 8a + máy 4GB.
- PUBLIC/RESTRICTED, signed URL hết hạn, HLS segment, poster, 9:16 full-bleed.
- Audio gate VC3.3 vẫn phải pass (không đổi scope).

### 9.4 DoD
- [ ] P0–P4 merge; không còn `uploadVideoMedia` multipart/`/uploads`.
- [ ] Publish dùng đúng `POST /api/content/posts` + hydrate `{postId}`; **không gửi `schoolId`**, gửi `clientRequestId`.
- [ ] Retry create post cùng `clientRequestId` không tạo duplicate.
- [ ] Feed parse `PostResponseDto` + `media[].displayUrl/status/visibility`; author resolve qua `/users/{actorId}`.
- [ ] HLS PUBLIC/RESTRICTED, `isVideoUrlExpired` + refresh khi hết hạn; không auto-loop.
- [ ] `displayUrl=null`/PROCESSING/FAILED có UI; không crash list.
- [ ] Cover: bỏ qua được (default system), chọn được (USER, 1 media); TTL thumbnail 6h khi RESTRICTED.
- [ ] Mobile không gọi attach/internal; không gửi `video`/`schoolId`/`width/height/durationMs/hasAudio`/`Idempotency-Key`.
- [ ] Log/Sentry sạch signed query; `stream_uid` = 0.
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm lint:boundaries`, `pnpm check:tokens`, `pnpm test -- --ci`, `pnpm contract:verify` xanh.
- [ ] Spec `docs/spec/video-composer.md` được cập nhật (PR docs riêng), đặc biệt §0.2, §11, §12.
- [ ] §10 xác nhận không còn gap mobile.

---

## 10. Gap mobile đã đóng (không còn open question)

| # | Chốt cuối | Mobile action |
|---|---|---|
| G1 | Cover optional; default Stream; USER + 1 media; TTL 6h khi RESTRICTED | P4 |
| G2 | `PostResponseDto` + `status/visibility` nullable; feed item không author | P0/P3 + `usePostAuthor` fetch |
| G3 | Không error code; dùng `expiresAt` + Retry 1 lần | P3 |
| G4 | Manifest token bao segment | P5 verify |
| G5 | `schoolId` optional; backend derive USER | P2 bỏ `schoolId` |
| G6 | Path `/api/...`, envelope `{data}` | P0 |
| G7 | `clientRequestId` trong body; replay same key | P2 |
| G8 | 429 `metadata.retryAfterSeconds` + `Retry-After` | P1 |
| P9 | `likedByMe` ngoài phạm vi video | giữ `false`; plan reactions riêng |
| P10 | PROCESSING timeout | 5 phút (poll 2→3→5s); có thể chỉnh khi staging |

**Không còn điểm chặn ở mobile-app.** Nếu staging lệch contract, dừng P5, cập nhật backend plan/spec rồi mới sửa mobile.
