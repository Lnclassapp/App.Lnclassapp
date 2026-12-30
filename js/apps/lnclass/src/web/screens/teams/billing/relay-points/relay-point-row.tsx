import type { RelayPointRowModel } from "#contracts/teams/billing/relay-points.ts"
import billing from "#i18n/generated/teams/billing_relay_points.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { cx } from "#web/lib/cx.ts"

const t = scope(billing, "teams.billing.relay_points.relay_point_row")

export function RelayPointRow({ publicId, name, location, phone, active, schoolsCount }: RelayPointRowModel) {
  const path = `/teams/points-relais/${publicId}`
  return (
    <tr id={`relay_point_${publicId}`} className="align-middle">
      <td className="px-4 py-3 font-medium text-ink">
        <A href={path} className="text-brand-strong underline-offset-4 hover:underline">
          {name}
        </A>
      </td>
      <td className="px-4 py-3">{location}</td>
      <td className="px-4 py-3 tabular-nums">{phone}</td>
      <td className="px-4 py-3 text-right tabular-nums">{schoolsCount}</td>
      <td className="px-4 py-3">
        <span className={cx("rounded-full px-2 py-0.5 text-xs font-medium", active ? "bg-success-soft text-success" : "bg-mist text-mute")}>
          {t(active ? ".active" : ".inactive")}
        </span>
      </td>
      <td className="sticky-actions px-4 py-3">
        <div className="flex justify-end">
          <Dropdown label={t(".actions", { name })} id={`relay-point-actions-${publicId}`} fixed>
            <DropdownItem href={path} icon="building-storefront">
              {t(".show")}
            </DropdownItem>
            <DropdownItem href={`${path}/edit`} icon="pencil-square" modal>
              {t(".edit")}
            </DropdownItem>
            <DropdownItem href={`${path}/lots/new`} icon="plus" modal>
              {t(".new_batch")}
            </DropdownItem>
          </Dropdown>
        </div>
      </td>
    </tr>
  )
}
