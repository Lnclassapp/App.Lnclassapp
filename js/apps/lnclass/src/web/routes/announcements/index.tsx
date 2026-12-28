import { createFileRoute } from "@tanstack/react-router"
import type { InboxModel } from "#contracts/communication/inboxes.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Inbox } from "#web/screens/communication/inboxes/show.tsx"

export const Route = createFileRoute("/announcements/")({
  loader: ({ location }) => loadScreen<InboxModel>(pathOf(location)),
  component: () => <Inbox model={Route.useLoaderData()} />,
})
