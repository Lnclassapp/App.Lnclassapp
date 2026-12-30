import type { ReactNode } from "react"
import auth from "#i18n/generated/shared/auth.ts"
import { scope } from "#i18n/index.ts"
import { asset } from "#web/lib/asset.ts"
import { useBrandLogo } from "#web/lib/brand.ts"
import { A } from "./a.tsx"
import { HelpSheet } from "./help-sheet.tsx"

const t = scope(auth, "shared.auth_welcome")

/** `shared/_auth_help` : « Besoin d'aide ? » en haut des écrans de connexion. */
export const AuthHelp = () => (
  <div id="auth-help" className="flex min-h-bar items-center justify-end px-gutter lg:px-8">
    <HelpSheet triggerIcon="headset" triggerClassName="font-medium! text-brand-strong!" />
  </div>
)

/** `shared/_auth_welcome` : l'accueil bleu, en carte au téléphone (`card`), en panneau sur ordinateur (`panel`) ; l'écran rend les deux. */
export function AuthWelcome({
  variant,
  title,
  text,
  teacher = false,
}: {
  variant: "card" | "panel"
  title: ReactNode
  text?: ReactNode
  teacher?: boolean
}) {
  const image = asset(useBrandLogo({ teacher }))
  const logo = (size: string) => (
    <A
      href="/"
      aria-label={t(".logo_home")}
      className="flex w-fit min-h-tap shrink-0 items-center rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-brand"
    >
      <span className="grid place-items-center rounded-card bg-white p-1.5 shadow-lift">
        <img src={image} alt="" className={`${size} rounded-ln object-cover`} />
      </span>
    </A>
  )
  if (variant === "card")
    return (
      <section id="auth-welcome-card" aria-label="Lnclass" className="rounded-card p-5 shadow-lift lg:hidden bg-brand text-on-brand">
        <div className="flex items-center gap-4">
          {logo("size-12")}
          <p className="font-display text-2xl leading-tight font-medium">{title}</p>
        </div>
        {text && <p className="mt-3 text-sm leading-relaxed">{text}</p>}
      </section>
    )
  return (
    <aside
      id="auth-welcome-panel"
      aria-label="Lnclass"
      className="hidden items-center justify-center p-10 lg:sticky lg:top-0 lg:flex lg:h-dvh lg:self-start bg-brand text-on-brand"
    >
      <div className="grid max-w-sm justify-items-center gap-5 text-center">
        {logo("size-16")}
        <p className="font-display text-4xl leading-tight font-medium">{title}</p>
        {text && <p className="text-lg leading-relaxed">{text}</p>}
      </div>
    </aside>
  )
}
