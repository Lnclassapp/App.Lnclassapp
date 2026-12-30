import { createFileRoute } from "@tanstack/react-router"
import type { RevisionPrintModel } from "#contracts/catalog/revision-campaigns.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { PrintSheet } from "#web/screens/catalog/revision-campaigns/print-sheet.tsx"

export const Route = createFileRoute("/r/$short_path/imprimer/")({
  loader: ({ location }) => loadScreen<RevisionPrintModel>(pathOf(location)),
  component: () => <PrintSheet {...Route.useLoaderData()} />,
})
