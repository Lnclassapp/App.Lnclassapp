import { createFileRoute } from "@tanstack/react-router"
import type { EditAnnouncementModel } from "#contracts/communication/authored-messages.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditAnnouncement } from "#web/screens/communication/authored-messages/edit.tsx"

export const Route = createFileRoute("/announcements/$public_id/edit/")({
  loader: ({ location }) => loadScreen<EditAnnouncementModel>(pathOf(location)),
  component: () => <EditAnnouncement model={Route.useLoaderData()} />,
})
