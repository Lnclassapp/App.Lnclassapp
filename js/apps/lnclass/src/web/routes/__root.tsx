import dmSans from "@fonts/dm-sans-latin-wght-normal.woff2?url"
import { createRootRouteWithContext, HeadContent, Outlet, ScriptOnce, Scripts, useRouter, useRouterState } from "@tanstack/react-router"
import { lazy, type ReactNode, Suspense, useContext, useMemo } from "react"
import layouts from "#i18n/generated/shared/layouts.ts"
import { scope } from "#i18n/index.ts"
import { ModalHost } from "#web/components/frame.tsx"
import { Presence } from "#web/components/presence.tsx"
import { Toasts } from "#web/components/toasts.tsx"
import { VisitProgress } from "#web/components/visit-progress.tsx"
import type { Flash } from "#web/lib/flash.ts"
import { loadScreen } from "#web/lib/load-screen.ts"
import { HOLD_SUBMITS, usePageLifecycle } from "#web/lib/page-lifecycle.ts"
import { serverRequest } from "#web/lib/server-request.ts"
import { EMPTY_SHELL, type ShellModel } from "#web/lib/shell.ts"
import { ShellContext, type Theme, takeShellStale } from "#web/lib/shell-context.tsx"
import type { RouterContext } from "#web/router.tsx"
import appCss from "#web/styles/app.css?url"

const t = scope(layouts, "layouts")
// À part : ni un visiteur ni le premier affichage n'attendent la base du téléphone.
const Device = lazy(() => import("#web/screens/offline/device.tsx"))
const THEME_COLOR = "#0861e1"

type RootData = { shell: ShellModel; flash: Flash[]; theme: Theme | null }

export const Route = createRootRouteWithContext<RouterContext>()({
  loader: async ({ context }): Promise<RootData | null> => {
    // Un écran dans une fenêtre garde le cadre de la page en dessous.
    if (context.frame) return null
    const shell = await loadScreen<ShellModel>("/shell")
    const server = serverRequest()
    return { shell, flash: server?.flash ?? [], theme: server?.theme ?? null }
  },
  // Le cadre ne se relit qu'après une écriture, pas à chaque visite.
  staleTime: Number.POSITIVE_INFINITY,
  shouldReload: () => takeShellStale(),
  shellComponent: Document,
  component: Root,
})

const useRootData = (): RootData | null => useRouterState({ select: (state) => (state.matches[0]?.loaderData ?? null) as RootData | null })
const useIsFrame = (): boolean => Route.useRouteContext({ select: ({ frame }) => frame })

/** `layouts/application` : le document HTML. Dans une fenêtre, l'écran se pose dans la page déjà là. */
function Document({ children }: { children: ReactNode }) {
  const frame = useIsFrame()
  const data = useRootData()
  const nonce = useRouter().options.ssr?.nonce
  if (frame) return children
  const { user, offlineKey } = data?.shell ?? EMPTY_SHELL
  const theme = data?.theme ?? undefined
  return (
    <html lang="fr" data-theme={theme} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        {/* Une page de Rails restée ouverte recharge le document entier : ses scripts ne savent pas animer cet écran. */}
        <meta name="turbo-visit-control" content="reload" />
        <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
        {/* Le navigateur peint le bon fond avant la feuille de style (UDR-0065). */}
        <meta name="color-scheme" content={theme ?? "light dark"} suppressHydrationWarning />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="application-name" content="Lnclass" />
        <meta name="mobile-web-app-capable" content="yes" />
        {/* Trix y lit de quoi poser son style, qui cache la fenêtre « lien » de sa barre. */}
        {nonce && <meta name="csp-nonce" content={nonce} suppressHydrationWarning />}
        {offlineKey && <meta name="lnclass-offline-key" content={offlineKey} />}
        {/* La fiche d'application n'est déclarée qu'au compte connecté : un visiteur n'est pas invité à installer. */}
        {user && <link rel="manifest" href="/manifest.json" />}
        <meta name="theme-color" content={THEME_COLOR} />
        <link rel="icon" href="/favicon.ico" sizes="48x48" />
        <link rel="icon" href="/icon.png" type="image/png" sizes="512x512" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="preload" href={dmSans} as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="stylesheet" href={appCss} />
        <HeadContent />
      </head>
      <body className="group/body">
        <ScriptOnce>{HOLD_SUBMITS}</ScriptOnce>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

function Root() {
  const frame = useIsFrame()
  return frame ? <FramedScreen /> : <Page />
}

/** Le chemin d'un écran en fenêtre est le sien ; la personne et le thème viennent de la page. */
function FramedScreen() {
  const page = useContext(ShellContext)
  const path = usePath()
  const context = useMemo(() => ({ ...page, path }), [page, path])
  return (
    <ShellContext value={context}>
      <Outlet />
    </ShellContext>
  )
}

const usePath = (): string => useRouterState({ select: ({ resolvedLocation, location }) => (resolvedLocation ?? location).pathname })

function Page() {
  const data = useRootData()
  const path = usePath()
  const shell = data?.shell ?? EMPTY_SHELL
  const context = useMemo(() => ({ shell, theme: data?.theme ?? null, path }), [shell, data?.theme, path])
  usePageLifecycle(shell.clearCache)
  return (
    <ShellContext value={context}>
      <VisitProgress />
      {shell.outdatedBrowser && (
        <div className="outdated-browser" role="status">
          {t(".outdated_browser")}
        </div>
      )}
      <Toasts flash={data?.flash ?? []} />
      <Presence />
      {shell.offlineKey && (
        <Suspense fallback={null}>
          <Device key={shell.offlineKey} />
        </Suspense>
      )}
      <ModalHost>
        <Outlet />
      </ModalHost>
    </ShellContext>
  )
}
