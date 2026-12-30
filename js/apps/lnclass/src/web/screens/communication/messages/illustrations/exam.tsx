/** « Examen » : copie et chronomètre ; décorative, couleurs des tokens seulement. */
export const Exam = ({ className }: { className?: string | undefined }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={className}>
    <rect x="8" y="5" width="34" height="46" rx="4" className="fill-white" />
    <rect x="14" y="14" width="22" height="3" rx="1.5" className="fill-school" />
    <rect x="14" y="22" width="15" height="3" rx="1.5" className="fill-school" />
    <rect x="41" y="25" width="6" height="6" rx="1.5" className="fill-teacher" />
    <circle cx="44" cy="44" r="15" className="fill-teacher" />
    <circle cx="44" cy="44" r="10.5" className="fill-white" />
    <rect x="42.75" y="36" width="2.5" height="9.5" rx="1.25" className="fill-school" />
    <circle cx="44" cy="44" r="2.5" className="fill-school" />
  </svg>
)
