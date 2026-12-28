import { createFileRoute } from "@tanstack/react-router"
import type { CodeRegenerationModel } from "#contracts/teams/code-regenerations.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewCodeRegeneration } from "#web/screens/teams/code-regenerations/new.tsx"

export const Route = createFileRoute("/teams/schools/code-regenerations/new/")({
  loader: ({ location }) => loadScreen<CodeRegenerationModel>(pathOf(location)),
  component: () => <NewCodeRegeneration {...Route.useLoaderData()} />,
})
