/** « Félicitations » : coupe dorée, trois éclats ; décorative, couleurs des tokens seulement. */
export const Celebration = ({ className }: { className?: string | undefined }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={className}>
    <path d="M19 12H45V24C45 33 39 40 32 40C25 40 19 33 19 24Z" className="fill-gold" />
    <rect x="29" y="38" width="6" height="9" className="fill-gold" />
    <rect x="21" y="47" width="22" height="8" rx="2" className="fill-teacher" />
    <path d="M9 6L11 12L17 14L11 16L9 22L7 16L1 14L7 12Z" className="fill-brand" />
    <path d="M55 4L56.5 8.5L61 10L56.5 11.5L55 16L53.5 11.5L49 10L53.5 8.5Z" className="fill-brand" />
    <path d="M54 28L55.5 32.5L60 34L55.5 35.5L54 40L52.5 35.5L48 34L52.5 32.5Z" className="fill-brand" />
  </svg>
)
