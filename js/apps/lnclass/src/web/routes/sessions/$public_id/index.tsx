import { createFileRoute } from "@tanstack/react-router"
import type { CopyModel } from "#contracts/assessment/exercise-sessions.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ExerciseSessionShow } from "#web/screens/assessment/exercise-sessions/show.tsx"

export const Route = createFileRoute("/sessions/$public_id/")({
  loader: ({ location }) => loadScreen<CopyModel>(pathOf(location)),
  component: Screen,
})

function Screen() {
  const play = Route.useLoaderData()
  // Une autre copie repart de ses propres champs.
  return <ExerciseSessionShow key={play.sessionPublicId} {...play} />
}
