import { createRouter } from "@tanstack/react-router"
import { Column, Skeleton } from "./components/screen.tsx"
import { routeTree } from "./routeTree.gen.ts"

const Waiting = () => (
  <Column>
    <Skeleton />
  </Column>
)

export function getRouter() {
  return createRouter({ routeTree, scrollRestoration: true, defaultPendingComponent: Waiting })
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
