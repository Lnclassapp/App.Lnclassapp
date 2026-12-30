import { createFileRoute } from "@tanstack/react-router"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditProfileContact } from "#web/screens/identity/profile-contacts/edit.tsx"

export const Route = createFileRoute("/profile/contact/edit/")({
  // Rien à lire : le serveur vérifie seulement la connexion.
  loader: ({ location }) => loadScreen(pathOf(location)),
  component: EditProfileContact,
})
