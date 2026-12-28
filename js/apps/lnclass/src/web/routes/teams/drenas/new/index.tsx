import { createFileRoute } from "@tanstack/react-router"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewDrena } from "#web/screens/teams/drenas/new.tsx"

export const Route = createFileRoute("/teams/drenas/new/")({
  loader: ({ location }) => loadScreen<object>(pathOf(location)),
  component: NewDrena,
})
