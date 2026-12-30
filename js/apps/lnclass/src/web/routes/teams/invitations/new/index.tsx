import { createFileRoute } from "@tanstack/react-router"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewInvitation } from "#web/screens/teams/invitations/new.tsx"

export const Route = createFileRoute("/teams/invitations/new/")({
  loader: ({ location }) => loadScreen(pathOf(location)),
  component: NewInvitation,
})
