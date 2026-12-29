import { useEffect, useRef, useState } from "react"
import type { ProfileMaterialsModel } from "#contracts/identity/profile-materials.ts"
import texts from "#i18n/generated/identity/profile_materials.ts"
import navigation from "#i18n/generated/shared/navigation.ts"
import { scope, toSentence } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { type Errors, flashOf } from "#web/lib/api.ts"
import { asset } from "#web/lib/asset.ts"
import { useFrame } from "#web/lib/frame.ts"
import { MAX_TEACHER_MATERIALS } from "#web/lib/navigation.ts"
import { markShellStale } from "#web/lib/shell-context.tsx"
import { subjectIllustration } from "#web/lib/subjects.ts"

const t = scope(texts, "identity.profile_materials.show")
type Material = ProfileMaterialsModel["materials"][number]
/** Ce qu'a donné le dernier retrait. */
type Outcome = { removed: string | null; refused: readonly string[]; cut: boolean }
const NOTHING: Outcome = { removed: null, refused: [], cut: false }

/** « Mes matières », l'écran de retrait : une page au téléphone ; dès lg, il s'ouvre dans le panneau « Mon compte ». */
export function ProfileMaterials({ materials }: ProfileMaterialsModel) {
  const panel = useFrame()
  const [{ removed, refused, cut }, setOutcome] = useState(NOTHING)
  const succeeded = (reply: unknown) => {
    setOutcome({ ...NOTHING, removed: flashOf(reply)?.message ?? null })
    // La page sous le panneau montre aussi ces matières.
    markShellStale()
    void panel?.outer.invalidate()
  }
  const failed = ({ status, errors: { material_slugs: slugs = [], base = [] } }: { status: number; errors: Errors }) =>
    setOutcome({ ...NOTHING, refused: [...slugs, ...base], cut: status === 0 })

  return (
    <Shell title={t(".title")}>
      <div className="flex max-w-md flex-col gap-4">
        {/* Le panneau dit lui-même une coupure ; les notifications de la page restent derrière lui. */}
        {cut && !panel && <RequestFailed />}
        {removed && panel && (
          <p role="status" className="rounded-ln bg-success-soft px-4 py-3 text-sm font-medium text-success">
            {removed}
          </p>
        )}
        <div>
          <BackLink label={t(".back")} href="/teachers/menu" />
          <h1 className="font-display text-lg leading-tight font-medium text-ink">{t(".title")}</h1>
          <p className="mt-1 text-sm text-mute">
            {t(".count", { count: materials.length, max: MAX_TEACHER_MATERIALS })}
            {materials.length >= MAX_TEACHER_MATERIALS && ` ${t(".full")}`}
          </p>
        </div>

        <ul id="teacher_materials" className="divide-y divide-line">
          {materials.map((material) => (
            <MaterialRow
              key={material.slug}
              material={material}
              kept={materials.filter(({ slug }) => slug !== material.slug)}
              onSuccess={succeeded}
              onFailure={failed}
            />
          ))}
        </ul>

        {refused.length > 0 && (
          <p id="teacher_materials_error" role="alert" className="flex items-center gap-1.5 text-sm font-medium text-error">
            <Icon name="exclamation-circle" variant="mini" size="sm" />
            {toSentence(refused)}
          </p>
        )}
        <p className="rounded-ln bg-mist p-4 text-sm text-mute">{t(".kept_assignments")}</p>
      </div>
    </Shell>
  )
}

type MaterialRowProps = {
  material: Material
  /** Les matières qui restent ; sans elles, c'est la dernière et elle ne se retire pas. */
  kept: readonly Material[]
  onSuccess: (reply: unknown) => void
  onFailure: (result: { status: number; errors: Errors }) => void
}

function MaterialRow({ material: { slug, name, shortname }, kept, onSuccess, onFailure }: MaterialRowProps) {
  const { path, tint } = subjectIllustration(slug)
  return (
    <li id={`teacher_material_${slug}`} className="flex items-center gap-3 py-3">
      <span className={`grid size-12 shrink-0 place-items-center rounded-full ${tint}`}>
        <img src={asset(path)} alt="" className="size-8" aria-hidden="true" loading="lazy" />
      </span>
      <span className="min-w-0 flex-1 truncate text-ink" title={name}>
        {shortname.trim() ? shortname : name}
      </span>
      {kept.length > 0 && (
        <ActionForm action="/profile/materials" method="patch" scope="profile_materials" onSuccess={onSuccess} onFailure={onFailure}>
          <input type="hidden" name="profile_materials[screen]" value="removal" autoComplete="off" />
          {kept.map((other) => (
            <input key={other.slug} type="hidden" name="profile_materials[material_slugs][]" value={other.slug} autoComplete="off" />
          ))}
          <Button type="submit" variant="secondary" size="sm" aria-label={t(".remove_label", { material: name })}>
            {t(".remove")}
          </Button>
        </ActionForm>
      )}
    </li>
  )
}

function RequestFailed() {
  const message = useRef<HTMLParagraphElement>(null)
  useEffect(() => message.current?.scrollIntoView({ block: "nearest" }), [])
  return (
    <p ref={message} role="alert" className="rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
      {navigation.shared.navigation.account_panel.request_failed}
    </p>
  )
}
