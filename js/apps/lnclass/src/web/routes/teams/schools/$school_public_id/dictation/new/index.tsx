import { createFileRoute } from "@tanstack/react-router"
import type { NewDictationModel } from "#contracts/teams/crm/dictations.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewDictation } from "#web/screens/teams/crm/dictations/new.tsx"

export const Route = createFileRoute("/teams/schools/$school_public_id/dictation/new/")({
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ location }) => loadScreen<NewDictationModel>(pathOf(location)),
  component: () => <NewDictation {...Route.useLoaderData()} />,
})
