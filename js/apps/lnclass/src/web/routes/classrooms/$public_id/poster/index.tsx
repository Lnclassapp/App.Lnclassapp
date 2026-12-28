import { createFileRoute } from "@tanstack/react-router"
import type { PosterModel } from "#contracts/classroom/posters.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Show } from "#web/screens/classroom/posters/show.tsx"

export const Route = createFileRoute("/classrooms/$public_id/poster/")({
  loader: ({ location }) => loadScreen<PosterModel>(pathOf(location)),
  component: () => <Show {...Route.useLoaderData()} />,
})
