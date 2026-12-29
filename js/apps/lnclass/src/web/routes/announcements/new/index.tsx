import { createFileRoute } from "@tanstack/react-router"
import type { NewAnnouncementModel } from "#contracts/communication/authored-messages.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewAnnouncement } from "#web/screens/communication/authored-messages/new.tsx"

export const Route = createFileRoute("/announcements/new/")({
  loader: ({ location }) => loadScreen<NewAnnouncementModel>(pathOf(location)),
  component: () => <NewAnnouncement model={Route.useLoaderData()} />,
})
