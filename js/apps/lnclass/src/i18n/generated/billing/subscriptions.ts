// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  billing: {
    price: "10 000 F",
    team_whatsapp: "05 84 25 80 85",
    team_whatsapp_url: "https://wa.me/2250584258085",
    subscriptions: {
      show: { title: "Mon abonnement", back: "Accueil" },
      status: {
        free: {
          title: { one: "Il te reste %{count} jour gratuit", other: "Il te reste %{count} jours gratuits" },
          text: "Ensuite, l'abonnement coûte %{price} jusqu'au %{date}.",
        },
        beta: { title: "Accès complet gratuit pendant la bêta", text: "Profite de tous les cours et exercices sans abonnement." },
        blocked: {
          title: "Ta période gratuite est terminée",
          text: "Tu vois toujours tes cours et tes exercices. Pour recommencer à t'entraîner, abonne-toi : %{price} jusqu'au %{date}.",
        },
        subscribed: { title: "Ton abonnement est actif", text: "Jusqu'au %{date}." },
      },
      where_to_buy: {
        title: "Où acheter ta carte",
        empty: {
          title: "Écris-nous pour trouver un point relais",
          description: "Aucun point relais n'est encore indiqué pour ton école. Écris-nous sur WhatsApp au %{number}.",
          action: "Écrire sur WhatsApp",
        },
      },
      activation_form: {
        title: "J'ai ma carte",
        label: "Code de ta carte",
        hint: "12 lettres et chiffres, au dos de ta carte",
        submit: "Activer mon abonnement",
        submitting: "Activation…",
      },
    },
    activations: {
      create: {
        activated: "Ton abonnement est actif jusqu'au %{date}",
        errors: {
          unknown: "Ce code n'existe pas. Vérifie-le sur ta carte.",
          card_used: "Cette carte a déjà été utilisée.",
          card_cancelled: "Cette carte n'est plus valable. Rapporte-la au point relais.",
          already_subscribed: "Tu es déjà abonné jusqu'au %{date}. Garde cette carte pour un camarade.",
          rate_limited: "Trop de tentatives. Réessaie dans quelques minutes.",
        },
      },
    },
  },
}
