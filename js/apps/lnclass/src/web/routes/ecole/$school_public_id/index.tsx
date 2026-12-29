import { createFileRoute } from "@tanstack/react-router"
import type { SchoolSignupLinkReply } from "#contracts/classroom/school-signup-links.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"

/** Le lien d'inscription d'un établissement : jamais un écran, l'entrée des élèves s'ouvre toujours. */
export const Route = createFileRoute("/ecole/$school_public_id/")({
  loader: ({ location }) => loadScreen<SchoolSignupLinkReply>(pathOf(location)),
})
