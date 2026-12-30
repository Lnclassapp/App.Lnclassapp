import type { AnnouncementCard } from "#contracts/communication/inboxes.ts"
import type { DismissalReply } from "#contracts/communication/message-dismissals.ts"
import messages from "#i18n/generated/communication/messages.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ButtonTo } from "#web/components/action-form.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Icon } from "#web/components/icon.tsx"
import { asset } from "#web/lib/asset.ts"
import { useBrandLogo } from "#web/lib/brand.ts"
import { cx } from "#web/lib/cx.ts"
import { useShell } from "#web/lib/shell-context.tsx"
import { useDismissal } from "../dismissal.ts"
import { announcementIllustration } from "../illustrations-helper.ts"
import { announcementExcerpt, announcementSignature } from "../messages-helper.ts"
import { type AnnouncementAudio, useAudio } from "../use-audio.ts"

const t = scope(messages, "communication")

export type CardProps = {
  card: AnnouncementCard
  context: "carousel" | "list" | "moderation"
  /** La croix « Masquer ». */
  dismissible: boolean
}

/** `communication/messages/_card` : une annonce dans son thème, jamais un lien. */
export function Card({ card, context, dismissible }: CardProps) {
  const role = useShell().user?.role
  const audio = useAudio(card.publicId)
  const { action, dismissed, restored } = useDismissal(card.publicId)
  // UDR-0173 §3 : sur les accueils de l'élève et de l'enseignant, une bannière, sans signature.
  const isWave = context === "carousel" && (role === "student" || role === "teacher")
  const id = `announcement_${card.publicId}`
  const art = isWave ? "size-24" : "size-16"
  return (
    <article
      id={id}
      aria-labelledby={`${id}_title`}
      data-announcement-theme={card.theme}
      className={
        isWave
          ? "relative flex min-h-40 gap-2 rounded-ln bg-brand-soft py-4 pr-2 pl-5 text-school"
          : "relative flex min-h-32 gap-2 rounded-ln bg-brand-soft py-2 pr-2 pl-4 text-school"
      }
    >
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
        {isWave ? card.official && <Official /> : <Signature card={card} />}
        <h3 id={`${id}_title`} className={isWave ? "text-lg leading-snug font-bold" : "text-base leading-snug font-medium"}>
          {card.title}
        </h3>
        <p className="line-clamp-2 text-sm">{announcementExcerpt(card.body)}</p>
        {context === "list" && card.dismissed && (
          <div className="flex flex-wrap items-center gap-2">
            <Badge size="sm">{t(".card.dismissed")}</Badge>
            <ButtonTo<DismissalReply>
              action={action}
              method="delete"
              onSuccess={restored}
              className="ui-button ui-button-sm ui-button-secondary"
            >
              {t(".card.restore")}
            </ButtonTo>
          </div>
        )}
        <p className="text-xs text-school/80" aria-live="polite">
          {audio.failed && t(".audio.unavailable")}
        </p>
      </div>
      <div className={cx("flex shrink-0 flex-col items-center justify-end gap-1.5", isWave ? "w-28" : "w-24")}>
        {card.image ? (
          <img
            src={`/announcements/${card.publicId}/image`}
            alt=""
            loading="lazy"
            decoding="async"
            className={`${art} rounded-ln object-cover`}
          />
        ) : (
          announcementIllustration(card.illustration, { className: art })
        )}
        {card.audio && <Player publicId={card.publicId} audio={audio} />}
      </div>
      {dismissible && !card.dismissed && (
        <ButtonTo<DismissalReply>
          action={action}
          form={{ className: "absolute top-0 right-0" }}
          onSuccess={dismissed}
          aria-label={t(".card.dismiss", { title: card.title })}
          className="grid size-tap cursor-pointer place-items-center rounded-tr-ln rounded-bl-card text-school hover:bg-school/5 focus-visible:outline-2 focus-visible:outline-brand"
        >
          <Icon name="x-mark" size="sm" />
        </ButtonTo>
      )}
    </article>
  )
}

const Official = () => <span className="sr-only">{t(".card.official")}</span>

/** L'équipe signe du logo du lecteur : orange pour un enseignant, bleu sinon. */
function Signature({ card }: { card: AnnouncementCard }) {
  const logo = useBrandLogo({ teacher: useShell().user?.role === "teacher" })
  const signature = announcementSignature(card)
  return (
    <p className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-school/80">
      {card.authorRole === "team" ? (
        <>
          <img src={asset(logo)} alt="" width={20} height={20} className="size-5 shrink-0 rounded-sm object-cover" />
          <span>{signature}</span>
        </>
      ) : (
        <>
          <Icon name="user" variant="mini" size="sm" />
          <span className="truncate">{signature}</span>
          {card.official && (
            <>
              <Icon name="check-badge" variant="solid" size="sm" className="text-brand-strong" />
              <Official />
            </>
          )}
        </>
      )}
    </p>
  )
}

/** Rien n'est téléchargé avant l'appui sur ▶ (`preload="none"`). */
function Player({ publicId, audio: { player, state, toggle } }: { publicId: string; audio: AnnouncementAudio }) {
  const src = `/announcements/${publicId}/audio`
  return (
    <div>
      <button
        type="button"
        data-state={state}
        aria-label={t(`.audio.labels.${state}`)}
        onClick={toggle}
        className={cx(
          "grid size-tap cursor-pointer place-items-center rounded-full text-school focus-visible:outline-2 focus-visible:outline-brand",
          state === "played" && "opacity-60",
        )}
      >
        <span className="grid size-8 place-items-center rounded-full border-2 border-white">
          <Icon name="play" variant="solid" size="sm" className={state === "playing" ? "hidden" : undefined} />
          <Icon name="pause" variant="solid" size="sm" className={state === "playing" ? undefined : "hidden"} />
        </span>
      </button>
      {/* biome-ignore lint/a11y/useMediaCaption: un message parlé de dix secondes, redit par le texte de la carte */}
      <audio ref={player} preload="none" src={src} />
      <noscript>
        <A href={src} className="text-xs font-medium underline">
          {t(".audio.fallback")}
        </A>
      </noscript>
    </div>
  )
}
