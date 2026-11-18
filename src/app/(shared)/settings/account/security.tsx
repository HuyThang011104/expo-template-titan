// Thin route: re-exports the feature screen.
// URL after group strip: `/settings/account/security` (S2).
// No fetch hooks, no atomic UI here.
export { AccountSecurityScreen as default } from "@/features/settings";
