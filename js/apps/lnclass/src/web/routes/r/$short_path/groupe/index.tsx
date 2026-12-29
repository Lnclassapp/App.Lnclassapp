import { createFileRoute } from "@tanstack/react-router"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"

/** Le clic est mesuré, puis le navigateur part vers l'invitation WhatsApp du moment. */
export const Route = createFileRoute("/r/$short_path/groupe/")({
  loaderDeps: ({ search }) => search,
  loader: ({ location }) => loadScreen<null>(pathOf(location)),
  component: () => null,
})
