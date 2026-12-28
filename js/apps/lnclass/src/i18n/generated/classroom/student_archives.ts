// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  classroom: {
    student_archives: {
      show: {
        page_title: "Mon historique",
        title: "Mon historique",
        summary: {
          count: { one: "exercice terminé", other: "exercices terminés" },
          none: "Aucun exercice terminé pour l'instant",
          note: "Ils restent ici, même si tu changes de classe.",
        },
        classrooms: {
          title: "Mes classes",
          detail_html: "%{level} · %{school} · %{year}",
          current: "Actuelle",
          since: "depuis le %{date}",
          between: "du %{from} au %{to}",
          day: "%-d %b",
          day_year: "%-d %b %Y",
        },
        results: { title: "Mes exercices terminés" },
      },
      month: { format: "%B %Y" },
      result_row: { date_format: "%-d %b", detail: "%{material} · %{date}" },
    },
  },
}
