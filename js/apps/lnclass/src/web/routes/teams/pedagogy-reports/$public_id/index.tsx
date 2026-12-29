import { createFileRoute } from "@tanstack/react-router"
import type { PedagogyReportModel } from "#contracts/teams/crm/pedagogy-reports.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { PedagogyReport } from "#web/screens/teams/crm/pedagogy-reports/show.tsx"

export const Route = createFileRoute("/teams/pedagogy-reports/$public_id/")({
  loader: ({ location }) => loadScreen<PedagogyReportModel>(pathOf(location)),
  component: () => <PedagogyReport {...Route.useLoaderData()} />,
})
