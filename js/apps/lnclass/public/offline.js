// « Retour » depuis cette page revient à une page gardée sans recharger : seule l'adresse changerait.
addEventListener("popstate", () => location.reload())
