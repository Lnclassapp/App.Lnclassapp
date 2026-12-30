import { ArticleImage } from "@lnclass/domain/communication/entities/article-image"
import texts from "#i18n/generated/teams/articles.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { FIELD_INPUT, FIELD_INVALID, FIELD_VALID, FieldError } from "#web/components/field.tsx"
import { cx } from "#web/lib/cx.ts"
import { useForm } from "#web/lib/forms.ts"
import type { ImageAlt } from "../../communication/use-image-alts.ts"

const t = scope(texts, "teams.articles.form")

type RowProps = { image: ImageAlt; number: number; onDescribe: (alt: string) => void; onEnter: () => void }
/** Une image du texte et sa description ; cachée et non envoyée quand l'image a quitté le texte. */
export function ImageAltRow({ image: { publicId, sgid, url, alt, shown }, number, onDescribe, onEnter }: RowProps) {
  const error = useForm().errors[`image_alts.${publicId}`]?.[0]
  const id = `article_image_alts_${publicId}`
  return (
    <li id={`article_image_${publicId}`} className="flex flex-col gap-3 sm:flex-row sm:items-start" data-sgid={sgid} hidden={!shown}>
      <img src={url} alt="" loading="lazy" className="size-16 shrink-0 rounded-sm bg-mist object-cover" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <label htmlFor={id} className="block text-sm font-medium text-ink">
          {/* Un seul nœud de texte : React coupe « {a} <span> » par un commentaire, et Chrome lit alors « image1 ». */}
          {`${t(".image_alt_label")} `}
          <span data-number="">{number}</span>
        </label>
        <span hidden={alt.trim() !== ""}>
          <Badge tone="warning" size="sm">
            {t(".image_alt_missing")}
          </Badge>
        </span>
        <input
          type="text"
          id={id}
          name={`article[image_alts][${publicId}]`}
          value={alt}
          disabled={!shown}
          maxLength={ArticleImage.ALT_MAX}
          autoComplete="off"
          className={cx(FIELD_INPUT, "min-h-tap", error ? FIELD_INVALID : FIELD_VALID)}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={cx(`${id}_hint`, error && `${id}_error`)}
          onChange={(event) => onDescribe(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return
            event.preventDefault()
            onEnter()
          }}
        />
        <p id={`${id}_hint`} className="text-sm text-mute">
          {t(".image_alt_hint")}
        </p>
        {error && <FieldError id={`${id}_error`}>{error}</FieldError>}
      </div>
    </li>
  )
}
