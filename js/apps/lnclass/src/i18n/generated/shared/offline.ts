// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  offline: {
    banner: {
      student: { offline: "Hors ligne. Tu lis une page gardée sur ton téléphone." },
      teacher: { offline: "Hors ligne. Vous lisez une page gardée sur votre téléphone." },
      saved_on: "Gardée le %{date}",
      date_format: "%{day}/%{month} à %{hour}:%{minute}",
    },
    start: { unavailable: "Ouvre cet exercice une fois avec du réseau pour le faire hors ligne." },
    copy: {
      footer: "Ta copie sera envoyée à ton enseignant dès que tu auras du réseau.",
      not_saved: "Copie non gardée : libère de la place sur ton téléphone, puis réessaie.",
      result_failed: "Copie gardée. La note s'affichera plus tard.",
    },
    result: {
      title: "Ta note",
      provisional: "Provisoire",
      percent: "%{percent} %",
      explain: "Note calculée sur ton téléphone. Elle sera confirmée à l'envoi.",
      back: "Retour à l'exercice",
      verdict: { correct: "Juste", wrong: "À revoir", unscored: "Non noté" },
    },
    queue: {
      pending: { one: "1 copie à envoyer", other: "%{count} copies à envoyer" },
      sending: "Envoi…",
      dismiss: "J'ai compris",
      synced: "Copie envoyée · %{percent} %",
      send_failed: "Envoi impossible pour l’instant. Les copies repartiront toutes seules.",
      rejected: {
        stale: "Exercice modifié depuis : copie non comptée.",
        forbidden: "Copie refusée par le serveur.",
        locked: "Copie refusée par le serveur.",
        invalid: "Copie refusée par le serveur.",
        wrong_owner: "Copie refusée par le serveur.",
        expired: "Copie trop ancienne : elle n'a pas été comptée.",
      },
    },
    teacher: {
      received: "Rendue hors ligne le %{completed} · reçue le %{received}",
      pack_before: "Corrigé reçu sur le téléphone le %{delivered}, avant cette copie",
      pack_before_short: "Corrigé reçu avant",
    },
  },
}
