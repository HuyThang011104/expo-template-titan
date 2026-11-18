// Thin route: re-exports the feature screen.
// URL after group strip: `/settings/account/sessions` (S2).
// No fetch hooks, no atomic UI here.
export { AccountSessionsScreen as default } from "@/features/settings";
