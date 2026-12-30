import { createFileRoute } from "@tanstack/react-router"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditProfilePin } from "#web/screens/identity/profile-pins/edit.tsx"

export const Route = createFileRoute("/profile/pin/edit/")({
  // Rien à lire : le serveur vérifie seulement la connexion.
  loader: ({ location }) => loadScreen(pathOf(location)),
  component: EditProfilePin,
})
