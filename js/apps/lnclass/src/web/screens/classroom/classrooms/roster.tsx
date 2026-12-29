import { useEffect, useRef } from "react"
import type { ClassroomRoster } from "#contracts/classroom/classrooms.ts"
import badges from "#i18n/generated/assessment/badges.ts"
import classrooms from "#i18n/generated/classroom/classrooms.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { REVEAL_LIMIT } from "#web/components/reveal.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { SearchButton, SearchForm, SearchResults } from "#web/components/search-form.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { cx } from "#web/lib/cx.ts"
import { ComprehensionTrophy, comprehensionBadgeClass } from "#web/screens/assessment/comprehension-helper.ts"
import { classroomStudentRow } from "#web/screens/classroom/classroom-screen-helper.ts"
import { RosterLabel } from "./roster-title.tsx"

const t = scope(classrooms, "classroom.classrooms.roster")
const level = scope(badges, "assessment.badges.levels")
const LEVELS = ["bronze", "silver", "gold", "diamond"] as const

type RosterProps = { classroomPublicId: string; studentsCount: number; roster: ClassroomRoster }

/** Les élèves : une recherche et un seul filtre à la fois (badge ou état), qui voyagent ensemble dans l'adresse. */
export function Roster({ classroomPublicId, studentsCount, roster }: RosterProps) {
  const { students, search, badge, state } = roster
  const path = `/classrooms/${classroomPublicId}`
  const filter = badge ? { badge } : state ? { state } : {}
  const isBlank = search.trim() === ""
  const field = useRef<HTMLInputElement>(null)
  // La recherche effacée (bouton, retour arrière) se lit aussi dans le champ, jamais sous les doigts de qui écrit.
  useEffect(() => {
    if (field.current && field.current !== document.activeElement) field.current.value = search
  }, [search])
  return (
    <section id="classroom_roster" aria-labelledby="classroom_roster_title" className="min-w-0">
      <RosterLabel count={studentsCount} newCount={roster.newCount} />
      <SearchForm action={path} id="classroom-roster-search" role="search" aria-label={t(".search_label")} className="mb-3">
        {Object.entries(filter).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <label htmlFor="classroom_roster_q" className="sr-only">
          {t(".search_label")}
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-4 grid place-items-center text-mute">
            <Icon name="magnifying-glass" size="sm" />
          </span>
          <input
            type="search"
            name="q"
            id="classroom_roster_q"
            ref={field}
            defaultValue={search}
            placeholder={t(".search_label")}
            autoComplete="off"
            className="min-h-12 w-full rounded-ln bg-line pr-4 pl-12 text-base text-ink placeholder:text-mute focus-visible:outline-2 focus-visible:outline-brand"
          />
        </div>
        <SearchButton variant="secondary" className="sr-only">
          {t(".search_submit")}
        </SearchButton>
      </SearchForm>
      <SearchResults id="classroom_roster_list">
        <Chips path={path} studentsCount={studentsCount} roster={roster} />
        <p id="classroom_roster_count" className="sr-only" role="status" aria-live="polite">
          {students.length > 0 ? t(".count", { count: students.length }) : isBlank ? t(".empty_filter") : t(".no_match")}
        </p>
        {students.length > 0 ? (
          <Group id="classroom_roster_group" label={t(".title", { count: studentsCount })} total={students.length}>
            {students.map((student, index) => (
              <Row key={student.publicId} {...classroomStudentRow(student, classroomPublicId)} folded={index >= REVEAL_LIMIT} />
            ))}
          </Group>
        ) : isBlank ? (
          <EmptyState title={t(".empty_filter")} icon="user-group" />
        ) : (
          <EmptyState title={t(".no_match")} icon="magnifying-glass">
            <Button href={path} variant="secondary" icon="x-mark">
              {t(".clear_search")}
            </Button>
          </EmptyState>
        )}
      </SearchResults>
    </section>
  )
}

type Chip = { key: string; label: string; count?: number | null; filter?: Record<string, string> }

function Chips({ path, studentsCount, roster }: { path: string; studentsCount: number; roster: ClassroomRoster }) {
  const { search, lateTotal } = roster
  const chips: Chip[] = [
    { key: "all", label: t(".all"), count: studentsCount },
    ...(lateTotal === null
      ? []
      : [
          { key: "late", label: t(".late"), count: lateTotal, filter: { state: "late" } },
          { key: "up_to_date", label: t(".up_to_date"), count: roster.upToDateTotal, filter: { state: "up_to_date" } },
        ]),
    { key: "none", label: level(".none"), count: roster.notYetTotal, filter: { badge: "none" } },
    ...LEVELS.map((badge) => ({ key: badge, label: level(`.${badge}`), filter: { badge } })),
  ]
  const current = roster.badge ?? roster.state ?? "all"
  const href = (filter: Record<string, string> = {}) => {
    const query = new URLSearchParams({ ...(search.trim() && { q: search }), ...filter })
    query.sort()
    return `${path}${query.size > 0 ? `?${query}` : ""}#classroom_roster`
  }
  return (
    <nav id="classroom_roster_badges" aria-label={t(".badges_label")} className="mb-3 flex gap-2 overflow-x-auto pb-1">
      {chips.map(({ key, label, count, filter }) => {
        const isCurrent = key === current
        const badge = LEVELS.find((one) => one === key)
        return (
          <A
            key={key}
            id={`classroom_roster_badge_${key}`}
            href={href(filter)}
            keepScroll
            aria-current={isCurrent ? "true" : undefined}
            className={cx(
              "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm",
              "focus-visible:outline-2 focus-visible:outline-brand",
              isCurrent ? "border-brand bg-brand text-on-brand" : "border-line bg-white text-ink hover:bg-mist",
            )}
          >
            {badge && <ComprehensionTrophy className={isCurrent ? "text-white" : comprehensionBadgeClass(badge, 1)} />}
            {label} {count !== null && count !== undefined && <span className="tabular-nums">{count}</span>}
          </A>
        )
      })}
      <span className="w-8 shrink-0" aria-hidden="true" />
    </nav>
  )
}
