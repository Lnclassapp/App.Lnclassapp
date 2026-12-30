// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  communication: {
    push: {
      title: "Lnclass",
      messages: {
        inactive: { body: "Ta classe avance. Un exercice t'attend sur Lnclass." },
        assignment_due: { body: "Un devoir de %{material} est à rendre demain." },
        assignment_new: {
          body: {
            one: "Ton prof de %{material} t'a donné %{count} exercice.",
            other: "Ton prof de %{material} t'a donné %{count} exercices.",
          },
          grouped: {
            one: "%{count} nouvel exercice t'attend : %{materials}.",
            other: "%{count} nouveaux exercices t'attendent : %{materials}.",
          },
        },
        quiz_prep: {
          body: {
            one: "Prépare ton interro de %{material} de demain : %{count} exercice.",
            other: "Prépare ton interro de %{material} de demain : %{count} exercices.",
          },
        },
        announcement: { body: "Nouvelle annonce de Lnclass." },
        result: {
          copy: { body: "Ta copie de %{material} est corrigée." },
          medal: { body: "Bravo ! Une nouvelle médaille en %{material}." },
        },
        unfinished: { body: "Tu as commencé un exercice de %{material}. Termine-le !" },
        teacher_assignment: {
          body: {
            one: "%{count} classe a cours aujourd'hui et attend votre exercice.",
            other: "%{count} classes ont cours aujourd'hui et attendent votre exercice.",
          },
        },
      },
    },
  },
}
