import { createFileRoute } from "@tanstack/react-router"
import type { PublicPageModel } from "#contracts/communication/pages.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Privacy } from "#web/screens/communication/pages/privacy.tsx"

export const Route = createFileRoute("/confidentialite/")({
  loader: ({ location }) => loadScreen<PublicPageModel>(pathOf(location)),
  component: Privacy,
})
