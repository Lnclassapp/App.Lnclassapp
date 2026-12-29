import { type KeyboardEvent, useId, useRef, useState } from "react"
import { FOCUS, type Slot } from "../lib.tsx"
import { Icon, type IconName } from "./icon.tsx"

export type Tab = { key: string; label: string; icon?: IconName; content: Slot }

export function Tabs({ label, tabs, selected }: { label: string; tabs: Tab[]; selected?: string }) {
  const id = useId()
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const [active, setActive] = useState(selected ?? tabs[0]?.key)

  function onKeyDown(event: KeyboardEvent) {
    const at = tabs.findIndex((tab) => tab.key === active)
    const last = tabs.length - 1
    const moves: Record<string, number> = {
      ArrowRight: at === last ? 0 : at + 1,
      ArrowLeft: at === 0 ? last : at - 1,
      Home: 0,
      End: last,
    }
    const target = moves[event.key]
    if (target === undefined) return
    event.preventDefault()
    setActive(tabs[target]?.key)
    buttons.current[target]?.focus()
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={onKeyDown}
        className="scrollbar-none flex gap-1 overflow-x-auto border-b border-line"
      >
        {tabs.map((tab, index) => (
          <button
            key={tab.key}
            ref={(button) => {
              buttons.current[index] = button
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${tab.key}`}
            aria-controls={`${id}-panel-${tab.key}`}
            aria-selected={tab.key === active}
            tabIndex={tab.key === active ? 0 : -1}
            onClick={() => setActive(tab.key)}
            className={`inline-flex min-h-tap cursor-pointer items-center gap-2 border-b-2 border-transparent px-4 text-sm font-medium whitespace-nowrap text-mute transition hover:text-ink focus-visible:-outline-offset-2 aria-selected:border-brand aria-selected:text-ink ${FOCUS}`}
          >
            {tab.icon && <Icon name={tab.icon} size="sm" />}
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.key}
          role="tabpanel"
          id={`${id}-panel-${tab.key}`}
          aria-labelledby={`${id}-tab-${tab.key}`}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: motif WAI-ARIA « tabs », comme chez Rails
          tabIndex={0}
          hidden={tab.key !== active}
          className="pt-5 focus:outline-none"
        >
          {tab.content}
        </div>
      ))}
    </div>
  )
}
