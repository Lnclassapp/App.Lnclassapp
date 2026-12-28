import type { SeriesRowModel } from "#contracts/teams/series.ts"
import series from "#i18n/generated/teams/series.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { useRefusal } from "../taxonomy-parts.tsx"

const t = scope(series, "teams.series.series_row")

export function SeriesRow({ row }: { row: SeriesRowModel }) {
  const { slug, name } = row
  const deleteId = `delete-series-${slug}`
  return (
    <tr id={`series_${slug}`} className="align-middle">
      <td className="px-4 py-3 font-medium whitespace-nowrap">{name}</td>
      <td className="px-4 py-3">
        <code className="font-mono text-xs text-mute">{slug}</code>
      </td>
      <td className="px-4 py-3">
        {row.levelNames.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {row.levelNames.map((level) => (
              <Badge key={level} size="sm">
                {level}
              </Badge>
            ))}
          </div>
        ) : (
          <span className="text-mute">{t(".no_level")}</span>
        )}
      </td>
      <td className="px-4 py-3 tabular-nums">{row.classroomsCount}</td>
      <td className="px-4 py-3 tabular-nums">{row.coursesCount}</td>
      <td className="sticky-actions px-4 py-3">
        <div className="flex justify-end">
          <Dropdown label={t(".actions", { name })} id={`series-actions-${slug}`} fixed>
            <DropdownItem href={`/teams/series/${slug}/edit`} icon="pencil-square" modal>
              {t(".edit")}
            </DropdownItem>
            <DropdownItem dialog={deleteId} icon="trash" tone="danger">
              {t(".delete")}
            </DropdownItem>
          </Dropdown>
        </div>
        <Modal
          title={t(".delete_title", { name })}
          id={deleteId}
          size="sm"
          footer={
            <>
              <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
              <ActionForm action={`/teams/series/${slug}`} method="delete" onFailure={useRefusal(deleteId)}>
                <Button type="submit" variant="danger" full>
                  {t(".confirm")}
                </Button>
              </ActionForm>
            </>
          }
        >
          <p className="text-sm text-mute">{t(".delete_body")}</p>
        </Modal>
      </td>
    </tr>
  )
}
