// Thin route: re-exports the feature screen.
// URL after group strip: `/settings/account` (account overview, S2).
// No fetch hooks, no atomic UI here.
export { AccountOverviewScreen as default } from "@/features/settings";
