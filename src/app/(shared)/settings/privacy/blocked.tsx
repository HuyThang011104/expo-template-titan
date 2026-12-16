// Thin route: re-exports the feature screen.
// URL after group strip: `/settings/privacy/blocked` (S3).
// No fetch hooks, no atomic UI here.
export { PrivacyBlockedScreen as default } from "@/features/settings";
