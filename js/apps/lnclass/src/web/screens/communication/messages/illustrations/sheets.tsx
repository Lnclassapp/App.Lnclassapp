/** « Fiches » : deux feuilles, une feuille végétale ; décorative, couleurs des tokens seulement. */
export const Sheets = ({ className }: { className?: string | undefined }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={className}>
    <rect x="10" y="8" width="34" height="44" rx="4" transform="rotate(-10 27 30)" className="fill-brand-strong" />
    <rect x="18" y="12" width="34" height="44" rx="4" className="fill-white" />
    <rect x="24" y="22" width="22" height="4" rx="2" className="fill-brand" />
    <rect x="24" y="31" width="15" height="4" rx="2" className="fill-brand" />
    <path d="M60 38C49 38 42 44 42 56C53 56 60 50 60 38Z" className="fill-success" />
  </svg>
)
