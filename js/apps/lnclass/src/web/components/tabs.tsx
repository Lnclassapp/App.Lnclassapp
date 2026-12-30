import { type KeyboardEvent, type ReactNode, useRef, useState } from "react"
import { Icon, type IconName } from "./icon.tsx"

export type Tab = { key: string; label: ReactNode; icon?: IconName; content: ReactNode }

/** `ui_tabs` : flèches gauche et droite, Début, Fin. */
export function Tabs({ id, label, tabs, selected }: { id: string; label?: string; tabs: readonly Tab[]; selected?: string | undefined }) {
  const [chosen, setChosen] = useState(selected ?? tabs[0]?.key)
  const list = useRef<HTMLDivElement>(null)
  const current = tabs.some((tab) => tab.key === chosen) ? chosen : tabs[0]?.key

  const keydown = (event: KeyboardEvent) => {
    const index = tabs.findIndex((tab) => tab.key === current)
    const last = tabs.length - 1
    const moves: Record<string, number> = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    }
    const target = moves[event.key]
    const tab = target === undefined ? undefined : tabs[target]
    if (target === undefined || !tab) return
    event.preventDefault()
    setChosen(tab.key)
    list.current?.querySelectorAll<HTMLElement>('[role="tab"]')[target]?.focus()
  }
  return (
    <div>
      <div
        ref={list}
        role="tablist"
        aria-label={label}
        onKeyDown={keydown}
        className="scrollbar-none flex gap-1 overflow-x-auto border-b border-line"
      >
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`${id}-tab-${tab.key}`}
            aria-controls={`${id}-panel-${tab.key}`}
            aria-selected={tab.key === current}
            tabIndex={tab.key === current ? 0 : -1}
            onClick={() => setChosen(tab.key)}
            className="inline-flex min-h-tap cursor-pointer items-center gap-2 border-b-2 border-transparent px-4 text-sm font-medium whitespace-nowrap text-mute transition hover:text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand aria-selected:border-brand aria-selected:text-ink"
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
          // biome-ignore lint/a11y/noNoninteractiveTabindex: un panneau d'onglet reçoit le focus (motif WAI-ARIA)
          tabIndex={0}
          hidden={tab.key !== current}
          className="pt-5 focus:outline-none"
        >
          {tab.content}
        </div>
      ))}
    </div>
  )
}
