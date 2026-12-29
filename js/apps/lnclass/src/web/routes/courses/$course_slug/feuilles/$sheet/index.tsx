import { createFileRoute } from "@tanstack/react-router"
import type { PrepareSheetModel } from "#contracts/catalog/prepare-sheets.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { PrepareSheetShow } from "#web/screens/catalog/prepare-sheets/show.tsx"

export const Route = createFileRoute("/courses/$course_slug/feuilles/$sheet/")({
  loader: ({ location }) => loadScreen<PrepareSheetModel>(pathOf(location)),
  component: () => <PrepareSheetShow model={Route.useLoaderData()} />,
})
