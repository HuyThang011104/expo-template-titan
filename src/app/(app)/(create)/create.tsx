import { Redirect } from "expo-router";

import { hrefs } from "@/shared/navigation/hrefs";

// Fallback for web / manual deep links.
// On native, Create is intercepted in `(app)/_layout.tsx`
// (`disabled` + `tabPress` → `/create-menu`), so this rarely shows.
export default function CreateIndex() {
  return <Redirect href={hrefs.createMenu()} />;
}
