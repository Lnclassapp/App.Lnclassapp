import { createFileRoute } from "@tanstack/react-router"
import type { SubscriptionModel } from "#contracts/billing/subscriptions.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Subscription } from "#web/screens/billing/subscriptions/show.tsx"

export const Route = createFileRoute("/abonnement/")({
  loader: ({ location }) => loadScreen<SubscriptionModel>(pathOf(location)),
  component: () => <Subscription {...Route.useLoaderData()} />,
})
