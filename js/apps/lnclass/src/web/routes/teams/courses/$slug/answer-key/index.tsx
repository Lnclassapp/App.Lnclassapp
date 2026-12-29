import { createFileRoute } from "@tanstack/react-router"
import type { AnswerKeyModel } from "#contracts/teams/answer-keys.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { AnswerKey } from "#web/screens/teams/answer-keys/show.tsx"

export const Route = createFileRoute("/teams/courses/$slug/answer-key/")({
  loader: ({ location }) => loadScreen<AnswerKeyModel>(pathOf(location)),
  component: () => <AnswerKey {...Route.useLoaderData()} />,
})
