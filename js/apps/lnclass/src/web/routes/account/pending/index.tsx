import { createFileRoute } from "@tanstack/react-router"
import type { PendingAccountModel } from "#contracts/identity/pending-accounts.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { PendingAccount } from "#web/screens/identity/pending-accounts/show.tsx"

export const Route = createFileRoute("/account/pending/")({
  loader: ({ location }) => loadScreen<PendingAccountModel>(pathOf(location)),
  component: () => <PendingAccount model={Route.useLoaderData()} />,
})
