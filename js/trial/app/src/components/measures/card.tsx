import type { ReactNode } from "react"
import type { Verdict } from "../../measures/verdict.ts"

const LOOKS: Record<Verdict, { text: string; className: string }> = {
  ok: { text: "Réussi", className: "bg-success-soft text-success" },
  bad: { text: "Raté", className: "bg-error-soft text-error" },
  unmeasured: { text: "Non mesuré", className: "bg-mist text-mute" },
}

export function MeasureCard({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-label={title} className="space-y-3 rounded-card bg-white p-5">
      <h2 className="text-xl font-medium text-ink">{title}</h2>
      {children}
    </section>
  )
}

export function Line({ name, value, verdict }: { name: string; value: string; verdict?: Verdict }) {
  return (
    <div data-verdict={verdict} className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm text-mute">{name}</p>
        <p className="text-lg font-medium text-ink tabular-nums">{value}</p>
      </div>
      {verdict && (
        <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-medium ${LOOKS[verdict].className}`}>{LOOKS[verdict].text}</span>
      )}
    </div>
  )
}

export const Note = ({ children }: { children: ReactNode }) => <p className="text-sm text-mute">{children}</p>
