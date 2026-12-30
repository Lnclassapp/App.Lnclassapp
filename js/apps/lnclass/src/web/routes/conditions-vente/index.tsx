import { createFileRoute } from "@tanstack/react-router"
import type { PublicPageModel } from "#contracts/communication/pages.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { SalesTerms } from "#web/screens/communication/pages/sales-terms.tsx"

export const Route = createFileRoute("/conditions-vente/")({
  loader: ({ location }) => loadScreen<PublicPageModel>(pathOf(location)),
  component: SalesTerms,
})
