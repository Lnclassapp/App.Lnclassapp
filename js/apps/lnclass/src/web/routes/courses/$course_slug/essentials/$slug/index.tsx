import { createFileRoute } from "@tanstack/react-router"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"

/** L'ancienne adresse d'une notion : le serveur renvoie à la fiche de révision ou à la leçon, ancrée sur la notion. */
export const Route = createFileRoute("/courses/$course_slug/essentials/$slug/")({
  loader: ({ location }) => loadScreen<never>(pathOf(location)),
})
