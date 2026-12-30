import { createFileRoute } from "@tanstack/react-router"
import type { CashboxModel } from "#contracts/teams/billing/cashboxes.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Cashbox } from "#web/screens/teams/billing/cashboxes/show.tsx"

export const Route = createFileRoute("/teams/caisse/")({
  loader: ({ location }) => loadScreen<CashboxModel>(pathOf(location)),
  component: () => <Cashbox {...Route.useLoaderData()} />,
})
