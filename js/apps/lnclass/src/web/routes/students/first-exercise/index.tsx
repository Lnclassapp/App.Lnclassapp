import { createFileRoute } from "@tanstack/react-router"
import type { FirstExerciseModel } from "#contracts/classroom/student-first-exercises.ts"
import { loadScreen } from "#web/lib/load-screen.ts"
import { FirstExerciseWindow } from "#web/screens/classroom/student-first-exercises/show.tsx"

export const Route = createFileRoute("/students/first-exercise/")({
  loader: () => loadScreen<FirstExerciseModel>("/students/first-exercise"),
  component: () => <FirstExerciseWindow model={Route.useLoaderData()} />,
})
