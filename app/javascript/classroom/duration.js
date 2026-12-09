// ⚡ FRONT · classroom/duration — « 12 min 05 s », « 1 h 02 min » à partir de secondes
// Rôle : le même rendu que le serveur pour les décomptes de la Salle de révision ; les libellés viennent de la vue (I18n), jamais du code
// ADR  : 0153

export function formatDuration(totalSeconds, labels) {
  const seconds = Math.max(0, Math.ceil(totalSeconds))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  const pad = (value) => String(value).padStart(2, "0")

  if (hours > 0) return `${labels.hours.replace("%{count}", hours)} ${labels.minutes.replace("%{count}", pad(minutes))}`
  if (minutes > 0) return `${labels.minutes.replace("%{count}", minutes)} ${labels.seconds.replace("%{count}", pad(rest))}`
  return labels.seconds.replace("%{count}", rest)
}
