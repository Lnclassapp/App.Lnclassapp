import { createFileRoute } from "@tanstack/react-router"
import type { FeaturesModel } from "#contracts/teams/cockpit/features.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ShowFeatures } from "#web/screens/teams/cockpit/features/show.tsx"

export const Route = createFileRoute("/teams/dashboard/features/")({
  loaderDeps: ({ search }) => search,
  loader: ({ location }) => loadScreen<FeaturesModel>(pathOf(location), { keepRefusals: true }),
  component: () => <ShowFeatures {...Route.useLoaderData()} />,
})
