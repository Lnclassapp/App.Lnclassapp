import { createFileRoute } from "@tanstack/react-router"
import type { ExerciseTextModel } from "#contracts/teams/exercises.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditExerciseText } from "#web/screens/teams/exercises/edit-text.tsx"

export const Route = createFileRoute("/teams/exercises/$public_id/texte/")({
  loader: ({ location }) => loadScreen<ExerciseTextModel>(pathOf(location)),
  component: () => <EditExerciseText {...Route.useLoaderData()} />,
})
