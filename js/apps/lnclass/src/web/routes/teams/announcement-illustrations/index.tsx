import { createFileRoute } from "@tanstack/react-router"
import type { AnnouncementIllustrationsModel } from "#contracts/teams/announcement-illustrations.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { AnnouncementIllustrations } from "#web/screens/teams/announcement-illustrations/index.tsx"

export const Route = createFileRoute("/teams/announcement-illustrations/")({
  loader: ({ location }) => loadScreen<AnnouncementIllustrationsModel>(pathOf(location)),
  component: () => <AnnouncementIllustrations model={Route.useLoaderData()} />,
})
