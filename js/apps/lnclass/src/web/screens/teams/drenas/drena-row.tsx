import type { DrenaRowModel } from "#contracts/teams/drenas.ts"
import drenas from "#i18n/generated/teams/drenas.ts"
import { scope } from "#i18n/index.ts"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"

const t = scope(drenas, "teams.drenas.drena_row")

export const DrenaRow = ({ drena: { publicId, slug, name, schoolsCount, classroomsCount } }: { drena: DrenaRowModel }) => (
  <tr id={`drena_${publicId}`} className="align-middle">
    <td className="px-4 py-3 font-medium text-ink">{name}</td>
    <td className="px-4 py-3">
      <code className="rounded-sm bg-mist px-1.5 py-0.5 font-mono text-xs text-ink">{slug}</code>
    </td>
    <td className="px-4 py-3 text-right tabular-nums">{schoolsCount}</td>
    <td className="px-4 py-3 text-right tabular-nums">{classroomsCount}</td>
    <td className="sticky-actions px-4 py-3">
      <div className="flex justify-end">
        <Dropdown label={t(".actions", { name })} id={`drena-actions-${publicId}`} fixed>
          <DropdownItem href={`/teams/drenas/${publicId}/edit`} icon="pencil-square" modal>
            {t(".edit")}
          </DropdownItem>
          <DropdownItem href={`/teams/drenas/${publicId}/deletion`} icon="trash" tone="danger" modal>
            {t(".delete")}
          </DropdownItem>
        </Dropdown>
      </div>
    </td>
  </tr>
)
