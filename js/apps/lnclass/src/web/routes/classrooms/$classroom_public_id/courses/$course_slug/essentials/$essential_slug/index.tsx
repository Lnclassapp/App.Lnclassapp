import { createFileRoute } from "@tanstack/react-router"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"

/** L'ancienne adresse d'une notion vue depuis une classe : le serveur renvoie à la leçon, ancrée sur la notion. */
export const Route = createFileRoute("/classrooms/$classroom_public_id/courses/$course_slug/essentials/$essential_slug/")({
  loader: ({ location }) => loadScreen<never>(pathOf(location)),
})
