import type { SheetImage } from "#contracts/catalog/sheets.ts"

/** L'image d'une question ; ses dimensions évitent le saut de mise en page. */
export const QuestionImage = ({ image }: { image: SheetImage | null }) =>
  image && (
    <img
      src={`/images/questions/${image.publicId}`}
      alt={image.alt ?? ""}
      width={image.width}
      height={image.height}
      loading="lazy"
      decoding="async"
      className="ps-figure"
    />
  )
