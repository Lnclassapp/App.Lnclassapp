import { RouterClient } from "@tanstack/react-router/ssr/client"
import { StrictMode, startTransition } from "react"
import { hydrateRoot } from "react-dom/client"
import { getRouter } from "./router.tsx"

// L'entrée fournie par TanStack Start charge aussi de quoi appeler des fonctions serveur (13 Ko) : l'application n'en a aucune.
const router = getRouter()

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <RouterClient router={router} />
    </StrictMode>,
  )
})
