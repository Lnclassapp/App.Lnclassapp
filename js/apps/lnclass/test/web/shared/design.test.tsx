import { Message } from "@lnclass/domain/communication/entities/message"
import { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } from "@tanstack/react-router"
import { expect, it } from "vitest"
import { DesignIndex } from "#web/screens/shared/design/index.tsx"
import { render } from "./render.tsx"

it("la page des composants montre les huit dessins d'annonce, à la taille des écrans", () => {
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory({ initialEntries: ["/design"] }) })
  const page = render(
    <RouterContextProvider router={router}>
      <DesignIndex />
    </RouterContextProvider>,
    "/design",
  )
  const drawings = [...page.matchAll(/data-illustration="(\w+)"[^>]*><svg [^>]*class="size-16"/g)]
  expect(drawings.map(([, key]) => key)).toEqual([...Message.ILLUSTRATIONS])
})
