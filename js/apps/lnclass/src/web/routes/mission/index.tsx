import { createFileRoute } from "@tanstack/react-router"
import type { PublicPageModel } from "#contracts/communication/pages.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Mission } from "#web/screens/communication/pages/mission.tsx"

export const Route = createFileRoute("/mission/")({
  loader: ({ location }) => loadScreen<PublicPageModel>(pathOf(location)),
  component: Mission,
})
