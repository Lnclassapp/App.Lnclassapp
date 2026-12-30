import { Article } from "@lnclass/domain/communication/entities/article"
import { ArticleImage } from "@lnclass/domain/communication/entities/article-image"
import type { ArticleFormImage, EditArticleModel } from "#contracts/teams/articles.ts"
import texts from "#i18n/generated/teams/articles.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Button } from "#web/components/button.tsx"
import { RadioGroup } from "#web/components/choice-group.tsx"
import { Field, FieldError } from "#web/components/field.tsx"
import { Icon, Spinner } from "#web/components/icon.tsx"
import { type EditorImages, RichTextEditor } from "#web/components/rich-text-editor.tsx"
import type { Errors } from "#web/lib/api.ts"
import { cx } from "#web/lib/cx.ts"
import { FormContext, useForm } from "#web/lib/forms.ts"
import { articleImages, imageMessages, MAX_IMAGE_WEIGHT } from "../../communication/article-form-helper.ts"
import { articlePath } from "../../communication/articles-helper.ts"
import { useCharacterCount } from "../../communication/use-character-count.ts"
import { useCoverPicker } from "../../communication/use-cover-picker.ts"
import { useImageAlts } from "../../communication/use-image-alts.ts"
import { ImageAltRow } from "./image-alt-row.tsx"

const t = scope(texts, "teams.articles.form")
const label = scope(texts, "activemodel.attributes.dtos/communication/article_input")

type FormProps = {
  action: string
  method: "post" | "patch"
  authorName: string
  /** Absent : un nouvel article. */
  article?: Pick<EditArticleModel["article"], "publicId" | "slug">
  values?: EditArticleModel["form"]
  coverUrl?: string | null
  images?: readonly ArticleFormImage[]
  /** Les erreurs d'une publication refusée, montrées avant tout envoi du formulaire. */
  refused?: Errors | null
  /** Un enregistrement refusé à son tour : ses erreurs prennent la place. */
  onRefusedAgain?: () => void
}

/** La fiche d'un article. L'adresse est tirée du titre à la création, puis figée (BL-10). */
export function ArticleForm(props: FormProps) {
  const { action, method, authorName, article, values, coverUrl = null, images = [], refused, onRefusedAgain } = props
  const upload = articleImages(article?.publicId ?? null)
  const max = Article.TITLE_MAX
  return (
    <ActionForm
      id="article-form"
      action={action}
      method={method}
      scope="article"
      values={values ?? { signature: "team" }}
      className="space-y-6"
      onFailure={({ errors }) => Object.keys(errors).length > 0 && onRefusedAgain?.()}
    >
      {(form) => (
        <FormContext value={{ ...form, errors: refused ?? form.errors }}>
          <Alert id="article_base_error" />
          <Field
            name="title"
            label={label(".title")}
            required
            maxLength={max}
            autoComplete="off"
            autofocus
            placeholder={t(".title_placeholder")}
            hint={article ? t(".title_hint_edit", { max, path: articlePath(article.slug) }) : t(".title_hint_new", { max })}
          />
          <Excerpt initial={values?.excerpt ?? ""} />
          <Cover initial={{ publicId: values?.cover_public_id ?? "", url: coverUrl }} upload={upload} />
          <Body images={images} upload={upload} />
          <RadioGroup
            name="signature"
            choices={[
              [t(".signature_team"), "team"],
              [t(".signature_author", { name: authorName }), "author"],
            ]}
            label={t(".signature_label")}
            hint={t(".signature_hint")}
            required
            columns={2}
          />
        </FormContext>
      )}
    </ActionForm>
  )
}

function Excerpt({ initial }: { initial: string }) {
  const max = Article.EXCERPT_MAX
  const { length, tone, status, onChange } = useCharacterCount({
    max,
    initial,
    near: (left) => t(".excerpt_near", { count: left }),
    full: () => t(".excerpt_full", { max }),
  })
  return (
    <div>
      <Field
        name="excerpt"
        label={label(".excerpt")}
        as="textarea"
        rows={3}
        maxLength={max}
        hint={t(".excerpt_hint", { max })}
        onChange={onChange}
      />
      <p id="article_excerpt_count" className={`text-right text-xs tabular-nums ${tone}`} aria-hidden="true">
        {t(".excerpt_count", { count: length, max })}
      </p>
      <span className="sr-only" aria-live="polite">
        {status}
      </span>
    </div>
  )
}

type CoverProps = { initial: { publicId: string; url: string | null }; upload: EditorImages }
/** Le fichier part avant l'enregistrement, jamais avec le formulaire : son champ n'a pas de nom. */
function Cover({ initial, upload }: CoverProps) {
  const { cover, status, busy, refusal, input, errorBox, pick, clear } = useCoverPicker(initial, upload)
  const error = useForm().errors.cover_public_id?.[0]
  return (
    <fieldset id="article_cover" className="space-y-3" aria-busy={busy || undefined}>
      <legend className="text-sm font-medium text-ink">{t(".cover_legend")}</legend>
      <div className="overflow-hidden rounded-ln border border-line bg-mist">
        {/* Décorative : la description de la couverture se saisit juste en dessous. */}
        <img
          id="article_cover_preview"
          className="aspect-video w-full object-cover"
          alt=""
          src={cover.url ?? undefined}
          hidden={cover.url === null}
        />
        <div
          id="article_cover_placeholder"
          className="flex aspect-video flex-col items-center justify-center gap-2 text-sm text-mute"
          hidden={cover.url !== null}
        >
          <Icon name="photo" size="lg" />
          <span>{t(".cover_placeholder")}</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="article_cover_file" className="block text-sm font-medium text-ink">
          {t(".cover_file_label")}
        </label>
        <input
          ref={input}
          type="file"
          id="article_cover_file"
          accept={upload.accept.join(",")}
          aria-invalid={error || refusal ? "true" : undefined}
          aria-describedby={cx(
            "article_cover_file_hint",
            error && "article_cover_public_id_error",
            refusal && "article_cover_upload_error",
          )}
          onChange={pick}
          className={cx(
            "block w-full cursor-pointer rounded-ln border bg-white text-sm text-ink file:mr-4 file:min-h-tap file:cursor-pointer file:border-0 file:bg-mist file:px-4 file:font-medium",
            error ? "border-error" : "border-line",
          )}
        />
        <Button
          variant="secondary"
          size="sm"
          className="min-h-tap"
          icon="trash"
          id="article_cover_remove"
          hidden={cover.url === null}
          onClick={clear}
        >
          {t(".cover_remove")}
        </Button>
      </div>
      <p id="article_cover_file_hint" className="text-sm text-mute">
        {t(".cover_hint", { max_side: ArticleImage.MAX_SIDE, max_bytes: MAX_IMAGE_WEIGHT })}
      </p>
      {error && <FieldError id="article_cover_public_id_error">{error}</FieldError>}
      <p id="article_cover_status" className="flex items-center gap-2 text-sm text-mute" aria-live="polite">
        {status && (
          <>
            <Spinner size="sm" />
            {status}
          </>
        )}
      </p>
      <p
        id="article_cover_upload_error"
        ref={errorBox}
        className="flex items-center gap-1.5 text-sm font-medium text-error"
        role="alert"
        tabIndex={-1}
        hidden={refusal === null}
      >
        <Icon name="exclamation-circle" variant="mini" size="sm" />
        <span>{refusal}</span>
      </p>
      <input type="hidden" id="article_cover_public_id" name="article[cover_public_id]" value={cover.publicId} autoComplete="off" />
      <Field name="cover_alt" label={label(".cover_alt")} maxLength={ArticleImage.ALT_MAX} autoComplete="off" hint={t(".cover_alt_hint")} />
    </fieldset>
  )
}

/** Le texte, puis « Images du texte » : une description par image, dans l'ordre du texte. */
function Body({ images, upload }: { images: readonly ArticleFormImage[]; upload: EditorImages }) {
  const alts = useImageAlts(images, imageMessages.uploaded)
  const total = alts.rows.filter(({ shown }) => shown).length
  return (
    <div id="article_editor" ref={alts.container} className="space-y-2">
      <RichTextEditor
        name="body"
        label={label(".body")}
        placeholder={t(".body_placeholder")}
        hint={t(".body_hint", { max_count: ArticleImage.MAX_PER_ARTICLE, max_bytes: MAX_IMAGE_WEIGHT })}
        images={upload}
        onChange={alts.renumber}
        onUploaded={alts.add}
        onAttached={alts.show}
        onRemoved={alts.hide}
      />
      <section
        id="article_images"
        className="space-y-3 rounded-ln border border-line bg-paper p-4"
        hidden={total === 0}
        aria-labelledby="article_images_title"
      >
        <h3 id="article_images_title" className="text-sm font-medium text-ink">
          {`${t(".images_title")} `}
          <span>({total})</span>
        </h3>
        <p className="text-sm text-mute">{t(".images_intro")}</p>
        <ul id="article_images_list" className="space-y-3">
          {alts.rows.map((image, index) => (
            <ImageAltRow
              key={image.publicId}
              image={image}
              number={index + 1}
              onDescribe={(alt) => alts.describe(image.sgid, alt)}
              onEnter={() => alts.backToText(image.sgid)}
            />
          ))}
        </ul>
      </section>
    </div>
  )
}
