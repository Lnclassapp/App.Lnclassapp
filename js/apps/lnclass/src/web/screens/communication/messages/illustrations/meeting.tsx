/** « Réunion » : table et trois chaises ; décorative, couleurs des tokens seulement. */
export const Meeting = ({ className }: { className?: string | undefined }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={className}>
    <rect x="7" y="14" width="14" height="18" rx="7" className="fill-teacher" />
    <rect x="25" y="10" width="14" height="22" rx="7" className="fill-brand" />
    <rect x="43" y="14" width="14" height="18" rx="7" className="fill-gold" />
    <rect x="4" y="34" width="56" height="8" rx="4" className="fill-school" />
    <rect x="12" y="40" width="5" height="16" rx="2.5" className="fill-school" />
    <rect x="47" y="40" width="5" height="16" rx="2.5" className="fill-school" />
  </svg>
)
