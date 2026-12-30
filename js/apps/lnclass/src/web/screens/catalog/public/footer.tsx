import { PUBLIC_LEVELS_PATH } from "#contracts/catalog/level-pages.ts"
import catalog from "#i18n/generated/catalog/public.ts"
import pages from "#i18n/generated/communication/public_pages.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { blogLink, publicPageLinks } from "#web/lib/public-pages.ts"
import { useShell } from "#web/lib/shell-context.tsx"

const t = scope(catalog, "catalog.public.footer")
const tl = scope(pages, "public_pages.links")

export function PublicFooter() {
  const shell = useShell()
  const links = [{ label: tl(".catalog"), href: PUBLIC_LEVELS_PATH }, blogLink(shell), ...publicPageLinks(shell)]
  return (
    <footer className="border-t border-ink/10">
      <div className="mx-auto max-w-page px-gutter py-8">
        <ul id="public_catalog_footer" aria-label={t(".label")} className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-mute">
          {links.map(
            (link) =>
              link && (
                <li key={link.href}>
                  <A
                    href={link.href}
                    className="inline-flex min-h-tap items-center hover:text-ink focus-visible:outline-2 focus-visible:outline-brand"
                  >
                    {link.label}
                  </A>
                </li>
              ),
          )}
        </ul>
      </div>
    </footer>
  )
}
