import { createFileRoute } from "@tanstack/react-router"
import type { RevisionReportModel } from "#contracts/teams/revision-reports.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { RevisionReport } from "#web/screens/teams/revision-reports/show.tsx"

export const Route = createFileRoute("/teams/dashboard/fiches/")({
  loaderDeps: ({ search }) => search,
  loader: ({ location }) => loadScreen<RevisionReportModel>(pathOf(location)),
  component: () => <RevisionReport {...Route.useLoaderData()} />,
})
