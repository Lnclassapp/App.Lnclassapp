/** « Date » : page de calendrier, pastille verte cochée ; décorative, couleurs des tokens seulement. */
export const Calendar = ({ className }: { className?: string | undefined }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={className}>
    <rect x="6" y="11" width="44" height="42" rx="6" className="fill-white" />
    <path d="M6 17A6 6 0 0 1 12 11H44A6 6 0 0 1 50 17V24H6Z" className="fill-error" />
    <rect x="15" y="6" width="5" height="11" rx="2.5" className="fill-school" />
    <rect x="36" y="6" width="5" height="11" rx="2.5" className="fill-school" />
    <circle cx="48" cy="48" r="11" className="fill-success" />
    <path d="M42.5 48.2L44.6 46.1L46.6 48.1L51.8 42.9L53.9 45L46.6 52.3Z" className="fill-white" />
  </svg>
)
