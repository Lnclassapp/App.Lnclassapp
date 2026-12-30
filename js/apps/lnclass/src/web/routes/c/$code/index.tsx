import { createFileRoute } from "@tanstack/react-router"
import type { JoinPageModel } from "#contracts/classroom/joins.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { JoinPage } from "#web/screens/classroom/joins/new.tsx"

export const Route = createFileRoute("/c/$code/")({
  loader: ({ location }) => loadScreen<JoinPageModel>(pathOf(location), { keepRefusals: true }),
  component: () => <JoinPage model={Route.useLoaderData()} />,
})
