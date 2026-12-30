import { createFileRoute } from "@tanstack/react-router"
import type { NewRemittanceModel } from "#contracts/teams/billing/remittances.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewRemittance } from "#web/screens/teams/billing/remittances/new.tsx"

export const Route = createFileRoute("/teams/versements/new/")({
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ location }) => loadScreen<NewRemittanceModel>(pathOf(location)),
  component: () => <NewRemittance {...Route.useLoaderData()} />,
})
