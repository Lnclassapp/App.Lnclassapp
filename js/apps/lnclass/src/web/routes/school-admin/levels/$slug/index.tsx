import { createFileRoute } from "@tanstack/react-router"
import type { DirectionLevelModel } from "#contracts/school-admin/levels.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Show } from "#web/screens/school-admin/levels/show.tsx"

export const Route = createFileRoute("/school-admin/levels/$slug/")({
  loader: ({ location }) => loadScreen<DirectionLevelModel>(pathOf(location)),
  component: () => <Show level={Route.useLoaderData()} />,
})
