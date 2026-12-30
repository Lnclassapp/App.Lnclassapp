// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  school_admin: {
    levels: {
      show: {
        back: "Accueil",
        subtitle: "%{classrooms} · %{students}",
        classrooms: { one: "%{count} classe", other: "%{count} classes" },
        students: { one: "%{count} élève", other: "%{count} élèves" },
      },
      classroom_card: {
        students: { zero: "Aucun élève", one: "1 élève", other: "%{count} élèves" },
        assignments: { zero: "Aucun devoir donné", one: "1 devoir donné", other: "%{count} devoirs donnés" },
        submitted: {
          zero: "0 devoir rendu sur %{total}",
          one: "1 devoir rendu sur %{total}",
          other: "%{count} devoirs rendus sur %{total}",
        },
        open: "Ouvrir la classe",
      },
    },
  },
}
