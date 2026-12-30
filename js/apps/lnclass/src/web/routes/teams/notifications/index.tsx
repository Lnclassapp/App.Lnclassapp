import { createFileRoute } from "@tanstack/react-router"
import type { PushSettingsModel } from "#contracts/teams/push-settings.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { PushSettings } from "#web/screens/teams/push-settings/show.tsx"

export const Route = createFileRoute("/teams/notifications/")({
  loader: ({ location }) => loadScreen<PushSettingsModel>(pathOf(location)),
  component: () => <PushSettings model={Route.useLoaderData()} />,
})
