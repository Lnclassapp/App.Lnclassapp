import { createFileRoute } from "@tanstack/react-router"
import type { AuthoredMessagesModel } from "#contracts/communication/authored-messages.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { AuthoredMessages } from "#web/screens/communication/authored-messages/index.tsx"

export const Route = createFileRoute("/announcements/mine/")({
  loader: ({ location }) => loadScreen<AuthoredMessagesModel>(pathOf(location)),
  component: () => <AuthoredMessages model={Route.useLoaderData()} />,
})
