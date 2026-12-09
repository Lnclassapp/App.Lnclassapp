# 🧠 DOMAINE · Entities::School::LevelComparison
# Rôle : le niveau le plus faible de l'accueil de la direction, le seul à recevoir un détail ; un compte, jamais un jugement
# UDR  : accueil-direction-adoption-des-enseignants (§3.4) · rows : tout objet qui répond à slug, submitted, expected
module Entities
  module School
    module LevelComparison
      # → String | nil : le slug du niveau dont la part de devoirs rendus est la plus basse (rapport exact, le premier en cas
      # d'égalité) ; nil sous deux niveaux comparables (un niveau sans devoir attendu ne se compare pas).
      def self.weakest_slug(rows)
        comparable = rows.select { it.expected.positive? }
        return if comparable.size < 2

        comparable.min_by { Rational(it.submitted, it.expected) }.slug
      end
    end
  end
end
