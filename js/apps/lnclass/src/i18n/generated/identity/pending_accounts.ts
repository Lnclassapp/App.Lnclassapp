// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  identity: {
    pending_accounts: {
      show: {
        page_title: "Compte en attente",
        sign_out: "Se déconnecter",
        student: {
          title: "Tu n'as pas encore de classe",
          description: "Choisis ta classe : ton établissement, ton niveau, puis ta classe.",
          join: "Choisir ma classe",
          archive: "Voir mon historique",
        },
        former_student: {
          title: "Tu n'as plus de classe active",
          description: "Choisis ta nouvelle classe. Tes classes et tes exercices terminés restent dans ton historique.",
        },
        teacher: {
          title: "Votre compte attend son école",
          description: "L'équipe Lnclass vous rattache à votre établissement. Vous serez prévenu dès que c'est fait.",
        },
        no_school: { title: "Vous n'êtes rattaché à aucun établissement", description: "Cherchez votre établissement pour le rejoindre." },
        join: "Rejoindre cet établissement",
        rate_limited: { title: "Trop de tentatives", message: "Réessayez dans une minute." },
        other: { title: "Votre compte est en attente", description: "Cet espace n'est pas encore ouvert. Contactez l'équipe Lnclass." },
        join_request: {
          pending: {
            title: "Votre demande est en cours de validation",
            description:
              "Établissement : %{school}. Demandez à un collègue déjà inscrit sur Lnclass de confirmer votre demande depuis son accueil, ou attendez la validation de l'équipe Lnclass.",
          },
          rejected: {
            title: "Votre demande n'a pas été acceptée",
            description: "Établissement : %{school}. Contactez l'équipe Lnclass si vous pensez qu'il s'agit d'une erreur.",
          },
        },
      },
    },
  },
}
