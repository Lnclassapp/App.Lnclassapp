// Généré par `pnpm i18n` depuis config/locales : ne pas modifier.
export default {
  date: { formats: { article_published: "%-d %B %Y" } },
  communication: {
    articles: {
      masthead: { logo_home: "Lnclass, accueil" },
      index: {
        page_title: "Blog",
        page_title_paged: "Blog, page %{page}",
        title: "Blog",
        back: "Accueil",
        og_title: "Le blog de Lnclass",
        description: "Conseils de révision, préparation du BEPC et du BAC, nouveautés : les articles de l'équipe Lnclass.",
        empty: {
          title: "Aucun article pour le moment",
          description: "Revenez bientôt : les premiers articles arrivent.",
          action: "Découvrir Lnclass",
        },
      },
      article_card: { published_on: "Publié le %{date}" },
      show: {
        back: "Blog",
        team_signature: "L'équipe Lnclass",
        published_on: "Publié le %{date}",
        status: { draft_hint: "Visible par l'équipe seulement.", archived_hint: "Retiré du blog : les visiteurs ne le voient plus." },
        next_label: "Suite de la lecture",
        discover: "Découvrir Lnclass",
        all_articles: "Tous les articles",
      },
      gone: {
        page_title: "Article indisponible",
        title: "Cet article n'est plus disponible",
        description: "Il a été retiré du blog de Lnclass.",
        all_articles: "Tous les articles",
      },
      head: { default_image_alt: "Logo de Lnclass" },
    },
  },
}
