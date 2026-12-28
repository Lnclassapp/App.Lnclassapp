import { createFileRoute } from "@tanstack/react-router"
import type { HomepageModel } from "#contracts/homepage/homepage.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Homepage } from "#web/screens/homepage/index.tsx"

export const Route = createFileRoute("/")({
  loader: ({ location }) => loadScreen<HomepageModel>(pathOf(location)),
  component: () => <Homepage {...Route.useLoaderData()} />,
})
