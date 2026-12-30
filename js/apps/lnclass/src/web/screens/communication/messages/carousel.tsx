import { useEffect, useRef } from "react"
import type { AnnouncementCard, AnnouncementCarousel } from "#contracts/communication/inboxes.ts"
import type { DismissalReply } from "#contracts/communication/message-dismissals.ts"
import inboxes from "#i18n/generated/communication/inboxes.ts"
import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { cx } from "#web/lib/cx.ts"
import { useShell } from "#web/lib/shell-context.tsx"
import { useDismissals } from "../dismissal.ts"
import { useCarousel } from "../use-carousel.ts"
import { Card } from "./card.tsx"

const t = scope(inboxes, "communication.inboxes.carousel")
const tHome = scope(navigation, "shared.home.sections.announcements")
const TITLE_ID = "student_home_announcements_title"

export type CarouselProps = {
  carousel: AnnouncementCarousel
  /** false : l'accueil de la direction, sans croix. */
  dismissible?: boolean
  /** Les accueils de l'élève et de l'enseignant : bande grise, sans points ; vide, elle reste pour les lecteurs d'écran. */
  student?: boolean
}
type Shown = { cards: readonly AnnouncementCard[]; version: number }

const served = (cards: readonly AnnouncementCard[]): Shown => ({ cards, version: 0 })
const replaced = ({ version }: Shown, { carousel }: DismissalReply): Shown => ({ cards: carousel.cards, version: version + 1 })

/** `communication/messages/_carousel` : à poser si `anyReadable`. Un masquage remplace la bande et rend le focus à son titre. */
export function Carousel({ carousel, dismissible = true, student = false }: CarouselProps) {
  const { cards, version } = useDismissals(carousel.cards, served, replaced)
  return <Band key={version} cards={cards} refocus={version > 0} dismissible={dismissible} student={student} />
}

type BandProps = { cards: readonly AnnouncementCard[]; refocus: boolean; dismissible: boolean; student: boolean }

function Band({ cards, refocus, dismissible, student }: BandProps) {
  const isTeacher = useShell().user?.role === "teacher"
  const { track, active, overflows } = useCarousel<HTMLUListElement>(student ? 0 : cards.length)
  const title = useRef<HTMLHeadingElement>(null)
  const isEmpty = student && cards.length === 0
  useEffect(() => {
    if (refocus) title.current?.focus()
  }, [refocus])

  return (
    <section
      id="student_home_announcements"
      aria-labelledby={TITLE_ID}
      className={
        isEmpty
          ? "sr-only"
          : student
            ? "min-w-0 bg-mist py-3 lg:bg-transparent lg:p-0"
            : "min-w-0 rounded-card bg-mist p-2.5 max-sm:-mx-gutter max-sm:rounded-none max-sm:px-gutter"
      }
    >
      <h2
        ref={title}
        id={TITLE_ID}
        tabIndex={-1}
        className={cx(
          "sr-only",
          student && !isEmpty && isTeacher && "lg:not-sr-only lg:px-4 lg:pb-2 lg:text-sm lg:font-semibold lg:text-mute",
        )}
      >
        {tHome(".title")}
      </h2>
      {isEmpty && <p>{t(".all_dismissed")}</p>}
      {cards.length > 0 && (
        <>
          <ul
            ref={track}
            className={cx(
              "scrollbar-none flex snap-x snap-mandatory gap-2 overflow-x-auto motion-safe:scroll-smooth lg:-mx-1.5 lg:gap-0",
              student && "scroll-pl-2 px-2 lg:px-0",
            )}
          >
            {cards.map((card) => (
              <li key={card.publicId} className="shrink-0 basis-11/12 snap-start sm:basis-1/2 lg:px-1.5">
                <Card card={card} context="carousel" dismissible={dismissible && !card.official} />
              </li>
            ))}
          </ul>
          {!student && (
            <div className={cx(overflows ? "flex" : "hidden", "justify-center gap-1.5 pt-2")} aria-hidden="true">
              {cards.map((card, index) => (
                <span
                  key={card.publicId}
                  className={index === active ? "h-1.5 w-4 rounded-full bg-brand" : "h-1.5 w-1.5 rounded-full bg-line"}
                />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
