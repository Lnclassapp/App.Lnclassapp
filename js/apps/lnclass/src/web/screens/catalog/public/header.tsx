import catalog from "#i18n/generated/catalog/public.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Button } from "#web/components/button.tsx"
import { asset } from "#web/lib/asset.ts"
import { useBrandLogo } from "#web/lib/brand.ts"
import { useShell } from "#web/lib/shell-context.tsx"

const t = scope(catalog, "catalog.public.header")

/** La barre des pages publiques : le logo, et « Se connecter » ou « Mon espace ». */
export function PublicHeader() {
  const { user } = useShell()
  return (
    <header className="sticky top-0 z-50 border-b border-ink/10 bg-paper/90 backdrop-blur">
      <nav aria-label={t(".label")} className="mx-auto flex h-bar max-w-page items-center justify-between gap-4 px-gutter">
        <A
          href="/"
          aria-label={t(".home")}
          className="flex min-h-tap items-center gap-2.5 rounded-full focus-visible:outline-2 focus-visible:outline-brand"
        >
          <img src={asset(useBrandLogo())} alt="" width={36} height={36} className="size-9 rounded-sm" />
          <span className="font-display text-xl font-medium tracking-tight">Lnclass</span>
        </A>
        {user ? (
          <Button href="/" variant="secondary" size="sm" icon="home">
            {t(".my_space")}
          </Button>
        ) : (
          <Button href="/login" variant="secondary" size="sm" icon="arrow-right-end-on-rectangle">
            {t(".sign_in")}
          </Button>
        )}
      </nav>
    </header>
  )
}
