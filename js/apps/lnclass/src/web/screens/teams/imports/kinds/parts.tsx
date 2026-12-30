import type { ReactNode } from "react"
import { Icon } from "#web/components/icon.tsx"

/** L'aide d'un type d'import, sous le champ de la fenêtre d'envoi. */
export const Help = ({ kind, title, children }: { kind: string; title: string; children: ReactNode }) => (
  <section id={`import-help-${kind}`} aria-labelledby={`import-help-${kind}-title`} className="space-y-4 rounded-ln bg-mist p-4 text-sm">
    <h3 id={`import-help-${kind}-title`} className="font-medium text-ink">
      {title}
    </h3>
    {children}
  </section>
)

export const Code = ({ children }: { children: ReactNode }) => <code className="font-mono text-xs text-ink">{children}</code>

/** Chaque clé du format, avec les autres écritures acceptées, et sa règle. */
export const Keys = ({ keys, className }: { keys: readonly { aliases: readonly string[]; rule: string }[]; className: string }) => (
  <dl className={className}>
    {keys.map(({ aliases, rule }) => (
      <div key={aliases[0]} className="space-y-0.5">
        <dt>
          {aliases.map((alias, index) => (
            <span key={alias}>
              {index > 0 && " · "}
              <Code>{alias}</Code>
            </span>
          ))}
        </dt>
        <dd className="text-mute">{rule}</dd>
      </div>
    ))}
  </dl>
)

export const Example = ({ title, json, hint }: { title: string; json: string; hint?: string }) => (
  <div className="space-y-1.5">
    <h4 className="font-medium text-ink">{title}</h4>
    <pre className="overflow-x-auto rounded-ln border border-line bg-white p-3 font-mono text-xs text-ink">
      <code>{json}</code>
    </pre>
    {hint !== undefined && <p className="text-mute">{hint}</p>}
  </div>
)

export const Note = ({ children }: { children: ReactNode }) => (
  <div className="flex items-start gap-2 text-ink">
    <Icon name="information-circle" variant="mini" size="sm" className="mt-0.5 shrink-0 text-brand-strong" />
    <p>{children}</p>
  </div>
)
