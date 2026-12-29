import type { FormEvent } from "react"
import type { StudyRoomPilotsModel } from "#contracts/teams/study-room-pilots.ts"
import texts from "#i18n/generated/study_rooms.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useVisit } from "#web/lib/navigation-hooks.ts"
import { PILOT_PATH, Target } from "./target.tsx"

const t = scope(texts, "teams.study_room_pilots.show")

/** « Pilote Révisions » : les niveaux et les classes où la salle de révision est ouverte. */
export const StudyRoomPilots = ({ levels, schools, school, classrooms }: StudyRoomPilotsModel) => (
  <Shell title={t(".title")} navKey="referential">
    <PageHeader title={t(".title")} subtitle={t(".description")} back={{ label: t(".back"), href: "/teams/referential" }} />
    <section className="mb-6 rounded-card border border-line bg-white p-4 shadow-card" aria-labelledby="study-room-levels">
      <h2 id="study-room-levels" className="font-medium text-ink">
        {t(".levels")}
      </h2>
      <ul className="divide-y divide-line">
        {levels.map((level) => (
          <Target key={level.key} target={level} scope="level" school={school} />
        ))}
      </ul>
    </section>
    <section className="rounded-card border border-line bg-white p-4 shadow-card" aria-labelledby="study-room-classes">
      <h2 id="study-room-classes" className="font-medium text-ink">
        {t(".classrooms")}
      </h2>
      <SchoolFilter key={school} schools={schools} school={school} />
      {school !== null &&
        (classrooms.length === 0 ? (
          <p className="text-sm text-mute">{t(".empty")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {classrooms.map((classroom) => (
              <Target key={classroom.key} target={classroom} scope="classroom" school={school} />
            ))}
          </ul>
        ))}
    </section>
  </Shell>
)

function SchoolFilter({ schools, school }: Pick<StudyRoomPilotsModel, "schools" | "school">) {
  const visit = useVisit()
  const filter = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const chosen = String(new FormData(event.currentTarget).get("school") ?? "")
    void visit(`${PILOT_PATH}?${new URLSearchParams({ school: chosen })}`)
  }
  return (
    <form action={PILOT_PATH} method="get" onSubmit={filter} className="my-4 flex flex-wrap items-end gap-3">
      <div>
        <label htmlFor="school" className="block text-sm font-medium text-ink">
          {t(".school")}
        </label>
        <select
          id="school"
          name="school"
          required
          defaultValue={school ?? ""}
          className="mt-1 min-h-tap rounded-ln border border-line px-3 text-ink"
        >
          <option value="" />
          {schools.map(({ publicId, name }) => (
            <option key={publicId} value={publicId}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <Button type="submit" variant="secondary">
        {t(".filter")}
      </Button>
    </form>
  )
}
