import { createFileRoute } from "@tanstack/react-router"
import type { ShowImportModel } from "#contracts/teams/imports.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ShowImport } from "#web/screens/teams/imports/show.tsx"

export const Route = createFileRoute("/teams/imports/$public_id/")({
  loader: ({ location }) => loadScreen<ShowImportModel>(pathOf(location)),
  component: () => <ShowImport {...Route.useLoaderData()} />,
})
