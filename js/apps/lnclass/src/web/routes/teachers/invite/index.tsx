import { createFileRoute } from "@tanstack/react-router"
import type { ReferralModel } from "#contracts/identity/referrals.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Referrals } from "#web/screens/identity/referrals/show.tsx"

export const Route = createFileRoute("/teachers/invite/")({
  loader: ({ location }) => loadScreen<ReferralModel>(pathOf(location)),
  component: () => <Referrals {...Route.useLoaderData()} />,
})
