import { createFileRoute } from "@tanstack/react-router"
import type { ContentsModel } from "#contracts/teams/cockpit/contents.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ShowContents } from "#web/screens/teams/cockpit/contents/show.tsx"

export const Route = createFileRoute("/teams/dashboard/contents/")({
  loaderDeps: ({ search }) => search,
  loader: ({ location }) => loadScreen<ContentsModel>(pathOf(location)),
  component: () => <ShowContents {...Route.useLoaderData()} />,
})
