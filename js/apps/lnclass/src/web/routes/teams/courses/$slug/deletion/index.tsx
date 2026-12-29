import { createFileRoute } from "@tanstack/react-router"
import type { CourseDeletionModel } from "#contracts/teams/courses.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { CourseDeletion } from "#web/screens/teams/courses/deletion.tsx"

export const Route = createFileRoute("/teams/courses/$slug/deletion/")({
  loader: ({ location }) => loadScreen<CourseDeletionModel>(pathOf(location)),
  component: () => <CourseDeletion {...Route.useLoaderData()} />,
})
