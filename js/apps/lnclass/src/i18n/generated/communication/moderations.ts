// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  communication: {
    moderations: {
      formats: { day: "%-d %b", first_day: "1ᵉʳ %b", time: "%H:%M", day_and_time: "%{day} à %{time}" },
      index: {
        page_title: { school_admin: "Enseignants · Annonces", team: "Toutes · Annonces" },
        title: "Annonces",
        filter: { label: "Filtrer les annonces par établissement", school: "Établissement", hint: "Nom ou sigle", submit: "Filtrer" },
        empty: {
          school_admin: "Vos enseignants n'ont aucune annonce en cours.",
          team: "Aucune annonce en cours.",
          search: "Aucune annonce pour cet établissement.",
        },
      },
      moderated_message: {
        line: "%{place} · %{dates}",
        dates: { scheduled: "Programmée le %{date}", published: "Publiée le %{date} · jusqu'au %{last_day}" },
        withdraw: "Retirer",
        withdraw_title: "Retirer cette annonce ?",
        withdraw_text: "Elle disparaîtra pour tous ses destinataires. Son auteur la verra « Retirée » et ne pourra pas la republier.",
        cancel: "Annuler",
      },
    },
  },
}
