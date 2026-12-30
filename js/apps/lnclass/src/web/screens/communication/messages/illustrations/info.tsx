/** « Information » : disque et « i » blanc ; décorative, couleurs des tokens seulement. */
export const Info = ({ className }: { className?: string | undefined }) => (
  <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false" className={className}>
    <circle cx="32" cy="32" r="28" className="fill-brand" />
    <circle cx="32" cy="19" r="4.5" className="fill-white" />
    <rect x="27.5" y="27" width="9" height="22" rx="4.5" className="fill-white" />
  </svg>
)
