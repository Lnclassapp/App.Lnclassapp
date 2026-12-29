import type { ReactNode } from "react"
import { cx } from "#web/lib/cx.ts"

type TileProps = {
  name: string
  title: string
  value: ReactNode
  note: string
  valueClass?: string
}

export const Tile = ({ name, title, value, note, valueClass = "text-4xl" }: TileProps) => (
  <div data-tile={name} className="rounded-card border border-line bg-white p-4">
    <p className="text-sm text-mute">{title}</p>
    <p data-value="" className={cx(valueClass, "font-display tabular-nums text-ink")}>
      {value}
    </p>
    <p className="text-xs text-mute">{note}</p>
  </div>
)
