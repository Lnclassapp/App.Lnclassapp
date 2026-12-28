// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  school_admin: {
    teachers: {
      index: {
        page_title: "Enseignants",
        title: "Enseignants",
        subtitle: {
          zero: "%{school} · aucun enseignant",
          one: "%{school} · %{count} enseignant",
          other: "%{school} · %{count} enseignants",
        },
        departed: "Enseignants retirés",
        caption: "Enseignants de %{school}",
        columns: { teacher: "Enseignant", material: "Matières", classrooms: "Classes", actions: "Actions" },
        no_classroom: "Aucune classe",
        missing: "non calculé",
        actions: "Actions pour %{name}",
        remove: "Retirer de l'établissement",
        empty: { title: "Aucun enseignant pour l'instant", description: "Un enseignant apparaît ici dès qu'il a rejoint l'établissement." },
      },
      removal: {
        title: "Retirer %{name} de l'établissement ?",
        body: "%{first_name} ne verra plus l'établissement ni ses classes. Ses devoirs encore actifs seront archivés : les élèves ne les verront plus à faire. Les classes, les élèves et leurs résultats restent. Vous pourrez le réintégrer depuis « Enseignants retirés ».",
        cancel: "Annuler",
        confirm: "Retirer",
        back: "← Enseignants",
      },
      destroy: {
        detached: {
          zero: "%{name} a été retiré(e) de l'établissement. Aucun devoir archivé.",
          one: "%{name} a été retiré(e) de l'établissement. 1 devoir archivé.",
          other: "%{name} a été retiré(e) de l'établissement. %{count} devoirs archivés.",
        },
      },
    },
  },
}
