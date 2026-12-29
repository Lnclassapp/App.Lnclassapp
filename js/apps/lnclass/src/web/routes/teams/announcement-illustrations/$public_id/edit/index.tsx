import { createFileRoute } from "@tanstack/react-router"
import type { EditAnnouncementIllustrationModel } from "#contracts/teams/announcement-illustrations.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditAnnouncementIllustration } from "#web/screens/teams/announcement-illustrations/edit.tsx"

export const Route = createFileRoute("/teams/announcement-illustrations/$public_id/edit/")({
  loader: ({ location }) => loadScreen<EditAnnouncementIllustrationModel>(pathOf(location)),
  component: () => <EditAnnouncementIllustration model={Route.useLoaderData()} />,
})
