import { createFileRoute } from "@tanstack/react-router"
import type { ModerationModel } from "#contracts/communication/moderations.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Moderation } from "#web/screens/communication/moderations/index.tsx"

export const Route = createFileRoute("/announcements/moderation/")({
  loader: ({ location }) => loadScreen<ModerationModel>(pathOf(location)),
  component: () => <Moderation model={Route.useLoaderData()} />,
})
