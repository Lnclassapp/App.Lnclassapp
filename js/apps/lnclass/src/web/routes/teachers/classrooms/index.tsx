import { createFileRoute } from "@tanstack/react-router"
import type { TeachingSelectionModel } from "#contracts/classroom/teaching-selections.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { TeachingSelection } from "#web/screens/classroom/teaching-selections/index.tsx"

export const Route = createFileRoute("/teachers/classrooms/")({
  loader: ({ location }) => loadScreen<TeachingSelectionModel>(pathOf(location)),
  component: () => <TeachingSelection {...Route.useLoaderData()} />,
})
