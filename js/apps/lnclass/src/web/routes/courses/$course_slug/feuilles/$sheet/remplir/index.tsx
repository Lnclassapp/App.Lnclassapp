import { createFileRoute } from "@tanstack/react-router"
import type { FillSheetModel } from "#contracts/catalog/prepare-sheets.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { PrepareSheetFill } from "#web/screens/catalog/prepare-sheets/fill.tsx"

export const Route = createFileRoute("/courses/$course_slug/feuilles/$sheet/remplir/")({
  loader: ({ location }) => loadScreen<FillSheetModel>(pathOf(location)),
  component: () => <PrepareSheetFill model={Route.useLoaderData()} />,
})
