import type { ReactNode } from "react"
import type { NotionGapsModel } from "#contracts/catalog/revision-sheets.ts"
import classroomCourses from "#i18n/generated/classroom/classroom_courses.ts"
import { l, scope } from "#i18n/index.ts"
import { RevealMore, useReveal } from "#web/components/reveal.tsx"

const t = scope(classroomCourses, "classroom.classroom_courses.notion_gaps")

/** L'encadré « Dans votre classe », à la fin d'une notion : les élèves à revoir, puis les lacunes levées ; une liste vide n'est pas rendue. */
export function NotionGaps({ detail: { pending, lifted }, essentialSlug }: { detail: NotionGapsModel; essentialSlug: string }) {
  const id = `notion-gaps-${essentialSlug}`
  return (
    <aside id={id} className="mt-4 rounded-card border border-line bg-white p-4 shadow-card font-sans" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`} className="text-base font-medium text-ink">
        {t(".title")}
      </h3>
      {pending.length > 0 && (
        <Students
          title={t(".pending_title", { count: pending.length })}
          rows={pending.map(({ displayName, openedOn, failedSessionsCount: count }) => ({
            name: displayName,
            note: t(".pending_since", { date: l(openedOn, "short"), failed: t(".failed_copies", { count }) }),
          }))}
        />
      )}
      {lifted.length > 0 && (
        <Students
          title={t(".lifted_title", { count: lifted.length })}
          rows={lifted.map(({ displayName, resolvedOn }) => ({
            name: displayName,
            note: t(".lifted_on", { date: l(resolvedOn, "short") }),
          }))}
        />
      )}
    </aside>
  )
}

function Students({ title, rows }: { title: ReactNode; rows: readonly { name: string; note: string }[] }) {
  const reveal = useReveal(rows.length)
  return (
    <div>
      <h4 className="mt-3 text-sm font-medium">{title}</h4>
      <ul ref={reveal.ref}>
        {rows.map(({ name, note }, index) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: deux élèves peuvent porter le même nom
            key={index}
            className="flex flex-wrap items-baseline justify-between gap-x-3 py-1 text-sm"
            {...reveal.item(index)}
          >
            <span className="text-ink">{name}</span> <span className="text-mute">{note}</span>
          </li>
        ))}
      </ul>
      <RevealMore reveal={reveal} />
    </div>
  )
}
