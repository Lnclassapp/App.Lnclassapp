import type { MaterialRowModel } from "#contracts/teams/materials.ts"
import materials from "#i18n/generated/teams/materials.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { SubjectBadge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { useRefusal } from "../taxonomy-parts.tsx"
import { categoryName } from "./form.tsx"

const t = scope(materials, "teams.materials.material_row")

export function MaterialRow({ material }: { material: MaterialRowModel }) {
  const { slug, name, category } = material
  const deleteId = `delete-material-${slug}`
  const formId = `delete-material-form-${slug}`
  return (
    <tr id={`material_${slug}`} className="align-middle">
      <td className="px-4 py-3">
        <SubjectBadge name={name} category={category} />
      </td>
      <td className="px-4 py-3 whitespace-nowrap">{material.shortname}</td>
      <td className="px-4 py-3 whitespace-nowrap text-mute">{categoryName(category)}</td>
      <td className="px-4 py-3 tabular-nums">{material.coursesCount}</td>
      <td className="px-4 py-3 tabular-nums">{material.teachersCount}</td>
      <td className="sticky-actions px-4 py-3">
        <div className="flex justify-end">
          <Dropdown label={t(".actions", { name })} id={`material-actions-${slug}`} fixed>
            <DropdownItem href={`/teams/materials/${slug}/edit`} icon="pencil-square" modal>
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
              <Button type="submit" variant="danger" form={formId}>
                {t(".confirm")}
              </Button>
            </>
          }
        >
          <ActionForm action={`/teams/materials/${slug}`} method="delete" id={formId} onFailure={useRefusal(deleteId)}>
            <p className="text-sm text-mute">{t(".delete_warning")}</p>
          </ActionForm>
        </Modal>
      </td>
    </tr>
  )
}
