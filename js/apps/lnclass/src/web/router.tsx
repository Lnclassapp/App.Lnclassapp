import { type AnyRoute, createBrowserHistory, createMemoryHistory, createRouter } from "@tanstack/react-router"
import { ErrorPage } from "./components/error-page.tsx"
import { screenErrorStatus } from "./lib/api.ts"
import { pathOf } from "./lib/load-screen.ts"
import { showServed } from "./lib/served.ts"
import { serverRequest } from "./lib/server-request.ts"
import { wholePath } from "./lib/whole-path.ts"
import { routeTree } from "./routeTree.gen.ts"

export type RouterContext = {
  /** Vrai dans un écran affiché par-dessus une page (`Frame`). */
  frame: boolean
}

/** L'adresse reste telle quelle : la lecture par défaut change un jeton comme `653366650e55` en nombre, et un nom répété en JSON. */
const searchAsWritten = {
  parseSearch: (search: string): Record<string, string | string[]> => {
    const params = new URLSearchParams(search)
    return Object.fromEntries(
      [...new Set(params.keys())].map((name) => {
        const [first = "", ...others] = params.getAll(name)
        return [name, others.length ? [first, ...others] : first]
      }),
    )
  },
  stringifySearch: (search: Record<string, unknown>): string => {
    const params = new URLSearchParams()
    for (const [name, value] of Object.entries(search)) {
      for (const one of Array.isArray(value) ? value : [value]) if (one !== undefined) params.append(name, String(one))
    }
    return params.size ? `?${params}` : ""
  },
}

/** L'adresse du navigateur, lue comme au serveur (`wholePath`) ; celle qu'il affiche ne change pas. */
function browserHistory() {
  const parseLocation = () => {
    const { location, history } = window
    const read = createMemoryHistory({ initialEntries: [wholePath(location) + location.search + location.hash] }).location
    return { ...read, state: history.state ?? read.state }
  }
  return createBrowserHistory({ parseLocation })
}

export function getRouter() {
  const server = serverRequest()
  const router = createRouter({
    routeTree,
    context: { frame: false },
    ...searchAsWritten,
    ...(server && { ssr: { nonce: server.nonce } }),
    ...(typeof window !== "undefined" && { history: browserHistory() }),
    // Chaque visite relit le serveur, et l'écran n'apparaît qu'avec ses données : jamais une page périmée.
    defaultStaleTime: 0,
    defaultStaleReloadMode: "blocking",
    // Le survol d'un lien prépare sa page pendant 10 secondes, comme Turbo.
    defaultPreloadStaleTime: 10_000,
    scrollRestoration: true,
    defaultErrorComponent: ({ error, reset }) => <ErrorPage status={screenErrorStatus(error)} onRetry={reset} />,
    defaultNotFoundComponent: () => <ErrorPage status={404} />,
  })
  // Une recherche, un filtre ou une page de liste ne change que la fin de l'adresse : sans cela, le routeur garde l'écran sans le relire.
  for (const route of Object.values(router.routesById) as AnyRoute[]) {
    if (route.options.loader && !route.isRoot) route.options.loaderDeps ??= ({ search }: { search: object }) => ({ search })
  }
  // En même temps que l'écran, jamais à sa lecture : une page lue au survol ne change pas le bandeau « Hors ligne » de celle affichée.
  if (!server) router.subscribe("onBeforeRouteMount", ({ toLocation }) => showServed(pathOf(toLocation)))
  return router
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
