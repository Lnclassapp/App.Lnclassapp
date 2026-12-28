// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  teams: {
    account_lookups: {
      show: {
        page_title: "Débloquer un compte",
        title: "Débloquer un compte",
        back: "Accueil",
        subtitle:
          "Retrouvez un compte par son numéro pour générer un code de récupération du code secret, réinitialiser un second facteur ou supprimer un compte élève sur demande.",
        search_label: "Rechercher un compte",
        contact: "Numéro de téléphone",
        contact_placeholder: "01 02 03 04 05",
        contact_hint:
          "Le numéro exact du compte, 10 chiffres. La recherche part dès le numéro complet. Il n'y a pas d'annuaire : un numéro incomplet ne trouve rien.",
        submit: "Rechercher",
        prompt_title: "Saisissez un numéro",
        prompt_description: "Le compte trouvé s'affichera ici, avec les actions possibles.",
        not_found_title: "Aucun compte pour ce numéro",
        not_found_description: "Vérifiez les 10 chiffres du numéro saisi (%{contact}).",
      },
      result: {
        own_account: "Votre compte",
        own_account_hint: "Vous ne pouvez pas débloquer votre propre compte : demandez-le à un autre membre de l'équipe.",
        classroom: "Classe",
        no_classroom: "Aucune classe active",
        team_role: "Rôle dans l'équipe",
        second_factor: "Second facteur",
        second_factor_confirmed: "Activé",
        second_factor_missing: "Non activé",
        issue_code: "Générer un code de récupération",
        reset_second_factor: "Réinitialiser le second facteur",
        reset_title: "Réinitialiser le second facteur de %{name} ?",
        reset_body:
          "Cette personne sera déconnectée de toutes ses sessions. À sa prochaine connexion, elle devra activer de nouveau la vérification en deux étapes.",
        cancel: "Annuler",
        confirm_reset: "Réinitialiser",
        delete_account: "Supprimer le compte",
      },
      team_roles: { admin: "Administration", content: "Contenu", field: "Terrain" },
    },
    second_factor_resets: { create: { done: "Second facteur réinitialisé pour %{name}." } },
  },
}
