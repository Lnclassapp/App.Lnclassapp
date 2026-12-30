import { createFileRoute } from "@tanstack/react-router"
import type { RevisionSheetsModel } from "#contracts/catalog/revision-sheets.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { RevisionSheetsIndex } from "#web/screens/catalog/revision-sheets/index.tsx"

export const Route = createFileRoute("/student/fiches/")({
  loader: ({ location }) => loadScreen<RevisionSheetsModel>(pathOf(location)),
  component: () => <RevisionSheetsIndex {...Route.useLoaderData()} />,
})
