import { createFileRoute } from "@tanstack/react-router"
import type { SessionResultModel } from "#contracts/assessment/session-results.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { SessionResultShow } from "#web/screens/assessment/session-results/show.tsx"

export const Route = createFileRoute("/sessions/$public_id/result/")({
  loader: ({ location }) => loadScreen<SessionResultModel>(pathOf(location)),
  component: Screen,
})

function Screen() {
  const result = Route.useLoaderData()
  return <SessionResultShow key={result.sessionPublicId} {...result} />
}
