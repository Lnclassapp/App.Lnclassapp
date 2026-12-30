// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  classroom: {
    assignment_follow_ups: {
      show: {
        back_label: "Retour",
        context: "%{classroom} · %{school}",
        assigned_on: "Assigné le %{date}",
        assigned_format: "%-d %b",
        see_exercise: "Voir l'exercice",
        subtitle: "%{classroom} · %{meta}",
        meta: { one: "%{subject} · %{count} question · %{due}", other: "%{subject} · %{count} questions · %{due}" },
        due: "à rendre %{date}",
        no_due: "sans date limite",
      },
      progress: {
        title: "Où en est la classe",
        done: { one: "fait", other: "faits" },
        pending: { one: "pas encore fait", other: "pas encore faits" },
        students: { one: "élève", other: "élèves" },
        bar_label: "Élèves qui ont fait l'exercice",
        pending_overdue: {
          one: "%{count} élève n'a pas rendu ce devoir, échu depuis le %{date}",
          other: "%{count} élèves n'ont pas rendu ce devoir, échu depuis le %{date}",
        },
        pending_open: { one: "%{count} élève n'a pas encore rendu ce devoir.", other: "%{count} élèves n'ont pas encore rendu ce devoir." },
        medals: { one: "La copie rendue : %{medals}.", other: "Parmi les %{count} copies : %{medals}." },
        remind: { one: "Relancer l'élève sur WhatsApp", other: "Relancer les %{count} sur WhatsApp" },
      },
      weakest: { title: "Questions les moins réussies", score: "%{correct}/%{answered}", score_label: "justes" },
      remediation: {
        title: "Remédiation à faire en classe",
        kicker: "Exercice proposé",
        why: {
          one: "Même fiche que le devoir, pour reprendre la question %{questions}, la moins réussie : %{gap} sur %{present} ont la lacune « %{essential} ».",
          other:
            "Même fiche que le devoir, pour reprendre les questions %{questions}, les moins réussies : %{gap} sur %{present} ont la lacune « %{essential} ».",
        },
        questions: { one: "%{count} question", other: "%{count} questions" },
        detailed: "Corrigé détaillé",
        pitfall_html: "Erreur fréquente : %{text}",
        question_number: "Question %{number}",
        correct_answer: { one: "Bonne réponse", other: "Bonnes réponses" },
        and: " et ",
      },
      students: {
        title: "Élèves",
        filters_label: "Filtrer les élèves",
        pending: "Pas encore faits %{count}",
        done: "Faits %{count}",
        medal: "%{level} %{count}",
      },
    },
  },
}
