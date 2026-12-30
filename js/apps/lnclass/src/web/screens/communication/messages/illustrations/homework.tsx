/** « Devoirs » : feuille et crayon ; décorative, couleurs des tokens seulement. */
export const Homework = ({ className }: { className?: string | undefined }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={className}>
    <rect x="8" y="6" width="36" height="50" rx="4" className="fill-white" />
    <rect x="14" y="16" width="24" height="4" rx="2" className="fill-brand" />
    <rect x="14" y="25" width="24" height="4" rx="2" className="fill-brand" />
    <rect x="14" y="34" width="15" height="4" rx="2" className="fill-brand" />
    <path d="M50 20L57 27L37 47L30 40Z" className="fill-gold" />
    <path d="M30 40L37 47L27 50Z" className="fill-school" />
  </svg>
)
