import { useEffect } from "react"
import errors from "#i18n/generated/errors/pages.ts"
import { scope } from "#i18n/index.ts"
import { Title } from "#web/layouts/title.tsx"
import { useHydrated } from "#web/lib/shell-context.tsx"
import { EmptyState, ErrorState } from "./states.tsx"

const t = scope(errors, "errors")

/** Les pages `errors/forbidden` et `errors/not_found` ; au-delà, une panne ou un réseau coupé, avec « Réessayer ». */
export function ErrorPage({ status, onRetry }: { status: number; onRetry?: () => void }) {
  const hydrated = useHydrated()
  // Sans réseau, l'écran passe au programme d'arrière-plan : la page gardée, ou « Pas de connexion ».
  useEffect(() => {
    if (status === 0 && navigator.serviceWorker?.controller) window.location.reload()
  }, [status])
  const known = status === 403 ? "forbidden" : status === 404 ? "not_found" : null
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-paper px-gutter py-10">
      <div className="w-full max-w-md">
        {known ? (
          <>
            <Title>{t(`.${known}.page_title`)}</Title>
            <EmptyState
              title={t(`.${known}.title`)}
              description={t(`.${known}.description`)}
              icon={known === "forbidden" ? "no-symbol" : "map"}
              action={{ label: t(`.${known}.home`), href: "/" }}
            />
          </>
        ) : (
          <ErrorState {...(hydrated && { onRetry: onRetry ?? (() => window.location.reload()) })} />
        )}
      </div>
    </main>
  )
}
