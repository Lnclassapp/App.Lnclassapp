// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    exercises: {
      question_types: {
        true_false: "Vrai / Faux",
        single_choice: "Choix unique",
        multiple_correct_2: "2 propositions correctes",
        multiple_correct_3: "3 propositions correctes",
        fill_blank: "Texte à trous",
        numeric: "Réponse en nombre",
        ordering: "Remettre dans l'ordre",
        matching: "Relier",
      },
      transition: {
        published: "Exercice « %{title} » publié.",
        archived: "Exercice « %{title} » archivé.",
        refusals: {
          transition_not_allowed:
            "Cet exercice est déjà dans cet état ou ne peut pas prendre ce statut. Rechargez la page pour voir son statut actuel.",
          parent_not_published: "Publiez d'abord la fiche de révision et sa fiche de cours.",
          not_publishable: "Ajoutez au moins une question bien construite avant de publier l'exercice.",
        },
      },
      edit_text: {
        title: "Modifier le texte de l'exercice",
        notice:
          "Les questions et les propositions ne s'ajoutent ni ne se retirent ici : réimportez la fiche de cours pour cela. Une nouvelle bonne réponse vaut pour les réponses suivantes ; les résultats déjà rendus ne changent pas.",
        exercise_title: "Titre",
        statement: "Sujet",
        hint: "Indice de l'exercice",
        question: "Question %{number}",
        content: "Énoncé",
        answers: "Propositions (cochez la bonne réponse)",
        answer: "Proposition %{number}",
        match: "Réponse reliée à la proposition %{number}",
        key: "Proposition %{number} : bonne réponse",
        explanation: "Corrigé",
        question_hint: "Indice",
        cancel: "Annuler",
        submit: "Enregistrer",
      },
      update_text: { updated: "Texte de l'exercice « %{title} » enregistré." },
      text_errors: {
        blank: "Ce champ est obligatoire.",
        too_long: "Ce texte est trop long.",
        content_blank: "L'énoncé est obligatoire.",
        answer_blank: "Chaque proposition doit avoir un texte.",
        structure_changed: "L'exercice a changé depuis l'ouverture de cette fenêtre. Fermez-la et rouvrez-la.",
        wrong_correct_count: "Le nombre de bonnes réponses ne convient pas à ce type de question.",
        duplicate_options: "Deux propositions ont le même texte.",
        blank_option: "Chaque proposition doit avoir un texte.",
        invalid: "Cette question n'est pas valide : vérifiez ses propositions et sa bonne réponse.",
      },
    },
  },
}
