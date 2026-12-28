/** « Congés » : soleil au-dessus de deux vagues ; décorative, couleurs des tokens seulement. */
export const Holidays = ({ className }: { className?: string | undefined }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={className}>
    <circle cx="38" cy="22" r="13" className="fill-gold" />
    <path d="M0 42C5 38 11 38 16 42C21 46 27 46 32 42C37 38 43 38 48 42C53 46 59 46 64 42V64H0Z" className="fill-brand" />
    <path d="M0 52C5 48 11 48 16 52C21 56 27 56 32 52C37 48 43 48 48 52C53 56 59 56 64 52V64H0Z" className="fill-brand-strong" />
  </svg>
)
