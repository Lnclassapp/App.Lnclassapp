import { createFileRoute } from "@tanstack/react-router"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewPinReset } from "#web/screens/identity/pin-resets/new.tsx"

export const Route = createFileRoute("/identity/pin-reset/new/")({
  loader: ({ location }) => loadScreen(pathOf(location)),
  component: NewPinReset,
})
