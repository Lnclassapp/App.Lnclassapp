// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  study_rooms: {
    terminee: {
      see_results: "Voir les réponses et le corrigé",
      retention_over: "Les rendus de cette séance ne sont plus conservés : l’année scolaire est terminée.",
    },
  },
  classroom: {
    study_room_results: {
      published: "Corrigé publié.",
      publish_invalid: "Le corrigé n’a pas pu être publié. Vérifie le texte.",
      publish_conflict: "Un corrigé était déjà publié : le tien n’a pas été enregistré.",
      graded: "Note enregistrée.",
      grade_invalid: "La note n’a pas pu être enregistrée. Vérifie la note et l’appréciation.",
      show: {
        title: "Après la séance",
        key_status: { automatic: "Corrigé automatique", manual: "Corrigé publié", pending: "Corrigé à venir" },
        key_hint: {
          automatic: "Le corrigé est disponible dès la clôture.",
          manual: "Le corrigé a été publié après la séance.",
          pending: "Le corrigé s’affichera ici dès qu’il sera publié.",
        },
        copies_hidden: "Tu n’as pas participé à cette séance : tu vois le sujet et le corrigé, pas les réponses des participants.",
        own_grade: "Ta note",
        your_answer: "Ta réponse",
        ranking_title: "Classement",
        questions_title: "Questions",
        others: { one: "La réponse d’un autre participant", other: "Les réponses des %{count} autres participants" },
        not_marked: "Non noté",
        no_rank: "–",
        points_score: "%{earned} sur %{total} points",
        mark: "%{mark} sur 20",
        key_label: "Corrigé",
        you: "Toi",
        verdict: { correct: "Juste", wrong: "À revoir", blank: "Sans réponse" },
        publish_title: "Publier le corrigé",
        publish_hint:
          "Écris le corrigé de chaque question à remplir. Une fois publié, il est visible de tous les membres et ne peut plus être modifié.",
        publish: "Publier le corrigé",
        grades_title: "Notes et appréciations",
        question_mark_label: "Question %{number} · %{total} points",
        mark_correct: "Juste",
        mark_wrong: "Fausse",
        mark_none: "Non marquée",
        grade_mark: "Note sur 20 : %{mark}",
        comment_label: "Appréciation",
        save_grade: "Enregistrer la note",
      },
    },
  },
}
