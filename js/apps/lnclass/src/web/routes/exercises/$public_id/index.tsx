import { createFileRoute } from "@tanstack/react-router"
import type { ExerciseModel } from "#contracts/assessment/exercises.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ExerciseShow } from "#web/screens/assessment/exercises/show.tsx"

export const Route = createFileRoute("/exercises/$public_id/")({
  loader: ({ location }) => loadScreen<ExerciseModel>(pathOf(location)),
  component: Screen,
})

function Screen() {
  const exercise = Route.useLoaderData()
  return <ExerciseShow key={exercise.publicId} {...exercise} />
}
