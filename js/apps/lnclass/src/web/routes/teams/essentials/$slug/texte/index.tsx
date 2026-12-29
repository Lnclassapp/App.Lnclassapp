import { createFileRoute } from "@tanstack/react-router"
import type { NotionTextModel } from "#contracts/teams/essentials.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditNotionText } from "#web/screens/teams/essentials/edit-text.tsx"

export const Route = createFileRoute("/teams/essentials/$slug/texte/")({
  loader: ({ location }) => loadScreen<NotionTextModel>(pathOf(location)),
  component: () => <EditNotionText {...Route.useLoaderData()} />,
})
