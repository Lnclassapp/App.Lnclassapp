// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  classroom: {
    posters: {
      poster: {
        brand: "Lnclass",
        qr_label: "QR code pour rejoindre la classe",
        steps: {
          scan: "Scanne le QR avec ton téléphone",
          student: "Touche « Je suis élève »",
          secret: "Tape ton numéro et choisis ton code secret",
        },
        footer: "Ta classe t'attend sur Lnclass.",
      },
      show: {
        title: "Affiche · %{classroom}",
        heading: "Affiche de la classe %{classroom}",
        print: "Imprimer",
        back: "Retour à la classe",
      },
    },
    school_posters: {
      show: {
        title: "Affiches · %{school}",
        heading: "Affiches des classes de %{school}",
        print: { one: "Imprimer l'affiche", other: "Imprimer les %{count} affiches" },
        back: "Retour à l'établissement",
        empty: "Aucune classe ouverte cette année.",
      },
    },
  },
}
