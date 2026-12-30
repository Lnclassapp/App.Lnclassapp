import { createFileRoute } from "@tanstack/react-router"
import type { NewImportModel } from "#contracts/teams/imports.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewImport } from "#web/screens/teams/imports/new.tsx"

export const Route = createFileRoute("/teams/imports/new/")({
  loader: ({ location }) => loadScreen<NewImportModel>(pathOf(location)),
  component: () => <NewImport {...Route.useLoaderData()} />,
})
