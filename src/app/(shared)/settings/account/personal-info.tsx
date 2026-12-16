// Thin route: re-exports the feature screen.
// URL after group strip: `/settings/account/personal-info` (S2).
// No fetch hooks, no atomic UI here.
export { PersonalInfoScreen as default } from "@/features/settings";
