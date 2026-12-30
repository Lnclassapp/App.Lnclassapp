import type { SelectableLevel } from "#contracts/classroom/teaching-selections.ts"
import type { TeachingReply } from "#contracts/classroom/teachings.ts"
import { Toggle } from "../teachings/toggle.tsx"

/** Les classes d'un niveau, à cocher. */
export const LevelGroup = ({ level, onToggled }: { level: SelectableLevel; onToggled: (reply: TeachingReply) => void }) => (
  <section>
    <h2 className="px-4 pb-2 text-sm font-medium text-mute">{level.name}</h2>
    <ul className="divide-y divide-line overflow-hidden rounded-card bg-white">
      {level.classrooms.map((classroom) => (
        <li key={classroom.publicId}>
          <Toggle classroom={classroom} onToggled={onToggled} />
        </li>
      ))}
    </ul>
  </section>
)
