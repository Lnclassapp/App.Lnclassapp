import { createFileRoute } from "@tanstack/react-router"
import type { SecondFactorModel } from "#contracts/identity/second-factors.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewSecondFactor } from "#web/screens/identity/second-factors/new.tsx"

export const Route = createFileRoute("/identity/second-factor/new/")({
  loader: ({ location }) => loadScreen<SecondFactorModel>(pathOf(location)),
  component: () => <NewSecondFactor {...Route.useLoaderData()} />,
})
