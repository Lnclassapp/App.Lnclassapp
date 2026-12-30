import type { LevelRowModel } from "#contracts/teams/levels.ts"
import levels from "#i18n/generated/teams/levels.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { useRefusal } from "../taxonomy-parts.tsx"

const t = scope(levels, "teams.levels.level_row")

export function LevelRow({ level }: { level: LevelRowModel }) {
  const { slug, name } = level
  const deleteId = `delete-level-${slug}`
  return (
    <tr id={`level_${slug}`} className="align-middle">
      <td className="px-4 py-3 font-medium whitespace-nowrap text-ink">
        <span className="flex items-center gap-2">
          {name}
          {!level.generatesClassrooms && (
            // L'aide suit le badge ; la cellule ne passe pas à la ligne, son panneau si.
            <span data-generation="outside" className="flex items-start gap-1 whitespace-normal">
              <span className="mt-3 whitespace-nowrap">
                <Badge tone="warning" size="sm" icon="exclamation-triangle">
                  {t(".outside_generation")}
                </Badge>
              </span>
              <InfoTip label={t(".outside_generation")}>{t(".outside_generation_tip")}</InfoTip>
            </span>
          )}
        </span>
      </td>
      <td className="px-4 py-3">
        <code className="font-mono text-xs text-mute">{slug}</code>
      </td>
      <td className="px-4 py-3 tabular-nums">{level.position}</td>
      <td className="px-4 py-3 whitespace-nowrap">{t.dynamic(`teams.levels.cycles.${level.cycle}`)}</td>
      <td className="px-4 py-3">
        {level.seriesNames.length > 0 ? (
          <span className="flex flex-wrap gap-1.5">
            {level.seriesNames.map((series) => (
              <Badge key={series} size="sm">
                {series}
              </Badge>
            ))}
          </span>
        ) : (
          <span className="text-mute">{t(".no_series")}</span>
        )}
      </td>
      <td className="px-4 py-3 tabular-nums">{level.classroomsCount}</td>
      <td className="px-4 py-3 tabular-nums">{level.coursesCount}</td>
      <td className="sticky-actions px-4 py-3">
        <div className="flex justify-end">
          <Dropdown label={t(".actions", { name })} id={`level-actions-${slug}`} fixed>
            <DropdownItem href={`/teams/levels/${slug}/edit`} icon="pencil-square" modal>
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
              <Button type="submit" form={`${deleteId}-form`} variant="danger" icon="trash">
                {t(".delete_confirm")}
              </Button>
            </>
          }
        >
          <p className="text-sm text-mute">{t(".delete_warning")}</p>
          <ActionForm action={`/teams/levels/${slug}`} method="delete" id={`${deleteId}-form`} onFailure={useRefusal(deleteId)} />
        </Modal>
      </td>
    </tr>
  )
}
