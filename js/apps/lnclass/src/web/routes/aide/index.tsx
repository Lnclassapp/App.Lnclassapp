import { createFileRoute } from "@tanstack/react-router"
import type { HelpModel } from "#contracts/communication/help.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Help } from "#web/screens/communication/help/show.tsx"

export const Route = createFileRoute("/aide/")({
  loader: ({ location }) => loadScreen<HelpModel>(pathOf(location)),
  component: () => <Help {...Route.useLoaderData()} />,
})
