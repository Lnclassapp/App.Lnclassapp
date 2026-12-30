import type { AdoptionModel, NudgeModel } from "#contracts/school-admin/classrooms.ts"
import classrooms from "#i18n/generated/school_admin/classrooms.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { avatarInitials } from "#web/components/avatar.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Progress } from "#web/components/progress.tsx"
import { REVEAL_LIMIT } from "#web/components/reveal.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { whatsappUrl } from "#web/lib/share.ts"
import { OutboundButton } from "#web/screens/share-helper.ts"
import { gapText } from "../direction-home-helper.ts"

const t = scope(classrooms, "school_admin.classrooms.adoption")

/** « 4 sur 6 ont donné un devoir », une barre, puis un geste par enseignant à relancer. */
export function Adoption({ adoption }: { adoption: AdoptionModel }) {
  const { total, adopted, nudges } = adoption
  if (total === 0)
    return (
      <Card id="direction_home_adoption">
        <h2 className="text-2xl font-medium text-ink">{t(".empty.title")}</h2>
        <p className="mt-1 text-sm text-mute">{t(".empty.description")}</p>
        <div className="mt-4">
          <Button href="/school-admin/school#school_link" variant="primary">
            {t(".empty.action")}
          </Button>
        </div>
      </Card>
    )
  const title = t(".title", { count: adopted, adopted, total })
  return (
    <Card id="direction_home_adoption">
      <p className="text-sm text-mute">{t(".label")}</p>
      <h2 className="mt-1 text-2xl font-medium text-ink tabular-nums">{title}</h2>
      <div className="mt-3">
        <Progress done={adopted} total={total} label={title} />
      </div>
      {nudges.length > 0 && (
        <div className="mt-3">
          <Group id="direction_home_nudges" label={t(".nudges_label")} total={nudges.length}>
            {nudges.map((nudge, index) => (
              <Nudge key={nudge.teacher.publicId} nudge={nudge} folded={index >= REVEAL_LIMIT} />
            ))}
          </Group>
        </div>
      )}
    </Card>
  )
}

/** Un inactif : « Lui écrire », sans numéro et sans mesure. Un enseignant sans classe : « Envoyer le lien », que le serveur compte. */
function Nudge({ nudge, folded }: { nudge: NudgeModel; folded: boolean }) {
  const { publicId, firstName, name, material } = nudge.teacher
  const inactive = nudge.kind === "inactive"
  const action = inactive ? (
    <A
      href={whatsappUrl(t(".write_message", { first_name: firstName }))}
      target="_blank"
      rel="noopener"
      aria-label={t(".write_label", { name })}
      className="inline-flex min-h-tap items-center font-medium text-brand-strong focus-visible:outline-2 focus-visible:outline-brand"
    >
      {t(".write")}
    </A>
  ) : (
    <OutboundButton
      path={`/school-admin/school/link-share?${new URLSearchParams({ teacher: publicId })}`}
      variant="ghost"
      size="sm"
      aria-label={t(".send_link_label", { name })}
    >
      {t(".send_link")}
    </OutboundButton>
  )
  return (
    <Row
      id={`nudge_${publicId}`}
      folded={folded}
      title={[name, material].filter((part) => part !== null).join(" · ")}
      detail={detailOf(nudge)}
      trailing={action}
      icon={<span className={inactive ? "text-warning" : "text-ink"}>{avatarInitials(name)}</span>}
      tint={inactive ? "bg-warning-soft" : "bg-tint-green"}
    />
  )
}

function detailOf(nudge: NudgeModel): string {
  if (nudge.kind === "without_classroom") return t(".without_classroom.detail")
  const classes = t(".classes", { count: nudge.teacher.classroomsCount })
  return nudge.gap.unit === "never" ? t(".inactive.never_detail", { classes }) : t(".inactive.detail", { classes, gap: gapText(nudge.gap) })
}
