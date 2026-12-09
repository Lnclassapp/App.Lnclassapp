# 🧠 DOMAINE · Entities::Analytics::ContentRules
# Rôle : règles figées de l'onglet « Contenus » du Cockpit : quand un exercice est « à corriger » (20 séances au moins, moins de 30 % de bonnes réponses ou plus de 30 % d'abandon) et ce qu'est une séance perdue
# ADR  : XXXX (événements d'usage v2) §4.2 · UDR : XXXX (cockpit de l'équipe) § Contenus
module Entities
  module Analytics
    module ContentRules
      # Un exercice fait moins de 20 fois sur la période n'est jamais jugé : trop peu de séances pour y lire un défaut du contenu.
      MIN_SESSIONS = 20
      # Moins de 30 % de bonnes réponses : la question échoue plus qu'une réponse au hasard ne le ferait.
      WEAK_CORRECT_PERCENT = 30
      # Plus de 30 % de séances abandonnées : l'exercice est trop long ou illisible.
      HIGH_ABANDONMENT_PERCENT = 30
      # Seules les séances terminées ou abandonnées comptent ; une séance encore ouverte n'a pas dit son issue.
      CLOSED_STATUSES = %w[completed abandoned].freeze

      module_function

      # Pourcentage (0 à 100) ; nil sans dénominateur, jamais 0 %. Entiers en entrée : une borne pile (30,0) reste exacte.
      def rate(part, whole) = whole.to_i.positive? ? (100.0 * part / whole) : nil

      def low_correct_rate?(rate) = !rate.nil? && rate < WEAK_CORRECT_PERCENT

      def high_abandonment_rate?(rate) = !rate.nil? && rate > HIGH_ABANDONMENT_PERCENT

      def weak?(sessions:, correct_rate:, abandonment_rate:)
        sessions >= MIN_SESSIONS && (low_correct_rate?(correct_rate) || high_abandonment_rate?(abandonment_rate))
      end

      # Une séance perdue : abandonnée, ou terminée sous 30 % de réussite.
      def lost_session?(status:, score_percent:)
        status == "abandoned" || (status == "completed" && !score_percent.nil? && score_percent < WEAK_CORRECT_PERCENT)
      end
    end
  end
end
