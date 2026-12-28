// Les briques des écrans « style Wave » : mêmes classes que app/views/shared/screens/ chez Rails.
import { Link, type LinkProps } from "@tanstack/react-router"
import { Children, type ReactNode, useState } from "react"
import { Icon } from "./icon.tsx"

export function InnerHeader({ title, subtitle, back }: { title: string; subtitle?: string; back: LinkProps }) {
  return (
    <header className="pb-2">
      <div className="flex items-center gap-1">
        <Link
          {...back}
          aria-label="Retour"
          className="-ml-3 grid size-tap shrink-0 place-items-center rounded-full text-ink focus-visible:outline-2 focus-visible:outline-brand"
        >
          <Icon name="arrowLeft" className="size-8" />
        </Link>
        <h1 className="min-w-0 flex-1 text-2xl leading-tight font-bold text-balance text-ink">{title}</h1>
      </div>
      {subtitle && <p className="pl-10 text-sm text-mute">{subtitle}</p>}
    </header>
  )
}

/** Règle 8 : trois lignes, puis « Voir plus (n) ». */
const REVEAL_LIMIT = 3

type GroupProps = { title: string; lifted?: boolean; bare?: boolean; children: ReactNode }

/** lifted : la carte qui chevauche la bande bleue, son titre dedans. bare : une seule ligne, qui dit déjà le titre. */
export function Group({ title, lifted = false, bare = false, children }: GroupProps) {
  const [all, setAll] = useState(false)
  const rows = Children.toArray(children)
  const hidden = all ? 0 : Math.max(0, rows.length - REVEAL_LIMIT)
  return (
    <section aria-label={title}>
      {!lifted && !bare && <h2 className="px-4 pb-2 text-sm font-semibold text-mute">{title}</h2>}
      <div className={`overflow-hidden rounded-card bg-white py-1 ${lifted ? "shadow-lift" : ""}`}>
        {lifted && <h2 className="px-4 pt-3 pb-1 text-xl font-medium text-ink">{title}</h2>}
        <ul>{hidden > 0 ? rows.slice(0, REVEAL_LIMIT) : rows}</ul>
        {hidden > 0 && (
          <button
            type="button"
            onClick={() => setAll(true)}
            className="flex min-h-tap w-full items-center justify-center px-4 text-base font-semibold text-brand-strong hover:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
          >
            Voir plus ({hidden})
          </button>
        )}
      </div>
    </section>
  )
}

type RowProps = { to: LinkProps; icon: ReactNode; tint?: string; title: string; detail?: string; trailing?: ReactNode }

export function Row({ to, icon, tint = "bg-brand-soft", title, detail, trailing }: RowProps) {
  return (
    <li>
      <Link
        {...to}
        className="flex min-h-tap items-center gap-3 px-4 py-2.5 transition hover:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand active:bg-mist"
      >
        <span aria-hidden="true" className={`grid size-10 shrink-0 place-items-center rounded-ln text-brand-strong ${tint}`}>
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base leading-snug font-medium text-pretty text-ink">{title}</span>
          {detail && <span className="block text-sm text-mute">{detail}</span>}
        </span>
        {trailing && <span className="shrink-0 text-right text-sm">{trailing}</span>}
      </Link>
    </li>
  )
}

export function Column({ children }: { children: ReactNode }) {
  return <main className="mx-auto max-w-180 space-y-6 px-gutter pt-4 pb-12">{children}</main>
}

const FAILURES = {
  network: { title: "Pas de réseau", text: "Ouvre cette page une fois avec du réseau : elle restera ensuite sur ton téléphone." },
  missing: { title: "Page introuvable", text: "Cette page n'existe plus." },
  error: { title: "Un problème est survenu", text: "Réessaie dans un instant." },
}

export function Failure({ reason, onRetry }: { reason: keyof typeof FAILURES; onRetry: () => void }) {
  const { title, text } = FAILURES[reason]
  return (
    <div role="alert" className="rounded-card bg-white p-6 text-center">
      <p className="text-lg font-medium text-ink">{title}</p>
      <p className="mt-1 text-sm text-mute">{text}</p>
      <button type="button" onClick={onRetry} className="ui-button ui-button-secondary ui-button-md mt-4">
        Réessayer
      </button>
    </div>
  )
}

/** Des blocs gris à la place du texte : ils ne sautent pas quand la page arrive. */
export function Skeleton() {
  return (
    <div role="status" aria-label="Chargement" className="space-y-3 rounded-card bg-white p-5">
      {["w-2/3", "w-full", "w-5/6"].map((width) => (
        <div key={width} className={`h-4 rounded-sm bg-line ${width}`} />
      ))}
    </div>
  )
}
