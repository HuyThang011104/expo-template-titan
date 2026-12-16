# Specs

> Nguồn sự thật cho các feature lớn. Code là nguồn sự thật về hành vi; spec chốt
> phạm vi, quyết định, contract và tiêu chí nghiệm thu. Kế hoạch thi công nằm ở
> `schedule/`, không nằm trong thư mục này.

| File                                       | Trạng thái                                                | Phạm vi                                                                            | Ghi chú                          |
| ------------------------------------------ | --------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------- |
| [`video-composer.md`](./video-composer.md) | Approved v1.0 — phạm vi đã chốt; API contract chờ backend | Video post dọc: capture, trim, cover, overlay, audio, draft, export, publish, feed | Đọc §0 trước; API chỉ là đề xuất |
| [`reels.md`](./reels.md) | Draft v0.1 — chờ duyệt; endpoint reels + view + duration là đề xuất | Reels fullscreen: pager dọc, 1 active, x2/seek/landscape, overlay, view-count, moderation | Pager-view + orientation cần rebuild dev-client |

## Reading order

1. `docs/design-system.md` — token, component, theme.
2. `docs/feel-spec.md` — anatomy, motion, haptics.
3. `docs/spec/video-composer.md` — quyết định + contract feature video.
4. `AGENTS.md` — boundary và hard rules.
