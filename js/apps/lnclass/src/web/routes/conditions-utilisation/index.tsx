import { createFileRoute } from "@tanstack/react-router"
import type { PublicPageModel } from "#contracts/communication/pages.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Terms } from "#web/screens/communication/pages/terms.tsx"

export const Route = createFileRoute("/conditions-utilisation/")({
  loader: ({ location }) => loadScreen<PublicPageModel>(pathOf(location)),
  component: Terms,
})
