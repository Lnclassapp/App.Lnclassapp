import { createFileRoute } from "@tanstack/react-router"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"

/** Le formulaire vit dans la fiche de l'école : le serveur y renvoie toujours. */
export const Route = createFileRoute("/teams/schools/$school_public_id/owner/edit/")({
  loader: ({ location }) => loadScreen<never>(pathOf(location)),
  component: () => null,
})
