import { createFileRoute } from "@tanstack/react-router"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"

/** « Croissance » vit dans le tableau de bord : cette ancienne adresse y mène toujours. */
export const Route = createFileRoute("/teams/growth/")({ loader: ({ location }) => loadScreen<never>(pathOf(location)) })
