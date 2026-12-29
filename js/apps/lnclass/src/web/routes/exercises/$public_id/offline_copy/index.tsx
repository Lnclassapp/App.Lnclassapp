import { createFileRoute } from "@tanstack/react-router"
import type { OfflineSheetModel } from "#contracts/assessment/offline-copies.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { OfflineCopyNew } from "#web/screens/assessment/offline-copies/new.tsx"

export const Route = createFileRoute("/exercises/$public_id/offline_copy/")({
  loader: ({ location }) => loadScreen<OfflineSheetModel>(pathOf(location)),
  component: Screen,
})

function Screen() {
  const sheet = Route.useLoaderData()
  return <OfflineCopyNew key={sheet.exercisePublicId} {...sheet} />
}
