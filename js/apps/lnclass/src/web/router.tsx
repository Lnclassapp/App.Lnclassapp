import { createRouter } from "@tanstack/react-router"
import { ErrorPage } from "./components/error-page.tsx"
import { screenErrorStatus } from "./lib/api.ts"
import { serverRequest } from "./lib/server-request.ts"
import { routeTree } from "./routeTree.gen.ts"

export type RouterContext = {
  /** Vrai dans un écran affiché par-dessus une page (`Frame`). */
  frame: boolean
}

export function getRouter() {
  const server = serverRequest()
  return createRouter({
    routeTree,
    context: { frame: false },
    ...(server && { ssr: { nonce: server.nonce } }),
    // Chaque visite relit le serveur, et l'écran n'apparaît qu'avec ses données : jamais une page périmée.
    defaultStaleTime: 0,
    defaultStaleReloadMode: "blocking",
    // Le survol d'un lien prépare sa page pendant 10 secondes, comme Turbo.
    defaultPreloadStaleTime: 10_000,
    scrollRestoration: true,
    defaultErrorComponent: ({ error, reset }) => <ErrorPage status={screenErrorStatus(error)} onRetry={reset} />,
    defaultNotFoundComponent: () => <ErrorPage status={404} />,
  })
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
