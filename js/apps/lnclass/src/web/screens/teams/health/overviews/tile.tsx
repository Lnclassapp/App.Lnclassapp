import type { ReactNode } from "react"
import { A } from "#web/components/a.tsx"
import { cx } from "#web/lib/cx.ts"

export const MISSION_CONTROL_LINK =
  "inline-flex min-h-tap items-center text-sm font-medium text-brand-strong underline focus-visible:outline-2 focus-visible:outline-brand"

type TileProps = {
  name: string
  title: string
  value: ReactNode
  note: string
  valueClass?: string
  link?: { text: string; href: string }
}

export const Tile = ({ name, title, value, note, valueClass = "text-4xl", link }: TileProps) => (
  <div data-tile={name} className="rounded-card border border-line bg-white p-4">
    <p className="text-sm text-mute">{title}</p>
    <p data-value="" className={cx(valueClass, "font-display tabular-nums text-ink")}>
      {value}
    </p>
    <p className="text-xs text-mute">{note}</p>
    {link && (
      <p className="mt-1">
        <A href={link.href} className={MISSION_CONTROL_LINK}>
          {link.text}
        </A>
      </p>
    )}
  </div>
)
