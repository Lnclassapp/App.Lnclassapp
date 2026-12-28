import { createRootRoute, HeadContent, Link, Navigate, Outlet, Scripts, useLocation } from "@tanstack/react-router"
import { type ReactNode, useEffect } from "react"
import { Banners } from "../components/banners.tsx"
import { buttonClass } from "../components/button.tsx"
import { Column, Skeleton } from "../components/screen.tsx"
import { readQuiet, watchInstall } from "../pwa/install.ts"
import { watchUpdates } from "../pwa/updates.ts"
import { RuntimeProvider, useSession } from "../store/context.tsx"
import styles from "../styles.css?url"

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "Lnclass essai" },
      { name: "theme-color", content: "#0861e1" },
      { name: "robots", content: "noindex" },
    ],
    links: [
      { rel: "stylesheet", href: styles },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/favicon.ico" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
  }),
  shellComponent: Document,
  component: App,
  notFoundComponent: NotFound,
})

if (typeof window !== "undefined") watchInstall()

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="fr">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

function App() {
  useEffect(() => {
    readQuiet()
    // En développement, le service worker servirait l'ancien code ; il n'existe d'ailleurs qu'après le build.
    if (import.meta.env.PROD) watchUpdates().catch((error: unknown) => console.warn("service worker non installé", error))
  }, [])
  return (
    <RuntimeProvider>
      <Banners />
      <Gate />
    </RuntimeProvider>
  )
}

/** Cookie refusé en pleine copie : l'élève la finit et la rend d'abord, elle partira après sa connexion. */
const OPEN_WHEN_EXPIRED = ["/exercices/", "/copies"]

function Gate() {
  const session = useSession()
  const path = useLocation({ select: ({ pathname }) => pathname })
  const active = session.status === "signed-in" && !session.expired

  if (path === "/connexion") return active ? <Navigate to="/" replace /> : <Outlet />
  if (session.status === "loading")
    return (
      <Column>
        <Skeleton />
      </Column>
    )
  if (session.status === "signed-out" || (session.expired && !OPEN_WHEN_EXPIRED.some((start) => path.startsWith(start))))
    return <Navigate to="/connexion" replace />
  // La clé : un autre élève ne voit jamais l'état d'un écran du précédent.
  return <Outlet key={session.student.public_id} />
}

function NotFound() {
  return (
    <Column>
      <div className="rounded-card bg-white p-6 text-center">
        <h1 className="text-lg font-medium text-ink">Page introuvable</h1>
        <Link to="/" className={`${buttonClass({})} mt-4`}>
          Retour à l'accueil
        </Link>
      </div>
    </Column>
  )
}
