// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  date: { formats: { due_short: "%a. %-d %b", due_long: "%A %-d %b", due_weekday: "%A" } },
  due_dates: {
    badge: {
      today: "À rendre aujourd'hui",
      tomorrow: "À rendre demain",
      weekday: "À rendre %{day}",
      later: "À rendre %{date}",
      late_yesterday: "En retard · prévu hier",
      late: "En retard · prévu %{date}",
    },
    teacher: { due: "Pour %{date}", none: "Sans date limite" },
  },
}
