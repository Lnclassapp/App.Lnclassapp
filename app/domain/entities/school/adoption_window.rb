# 🧠 DOMAINE · Entities::School::AdoptionWindow
# Rôle : fenêtre de lecture de l'accueil de la direction : les 7 derniers jours glissants (aujourd'hui compris) et les 7 d'avant
# UDR  : accueil-direction-adoption-des-enseignants (§3.1) · dates seules, le jour d'Abidjan est celui que l'appelant passe
module Entities
  module School
    module AdoptionWindow
      DAYS = 7

      # from, to : jours inclus.
      Span = Data.define(:from, :to) do
        def cover?(day) = day.between?(from, to)
      end
      Window = Data.define(:current, :previous)

      # today : le dernier jour de la fenêtre. → Window
      def self.ending(today)
        from = today - (DAYS - 1)
        Window.new(current: Span.new(from:, to: today), previous: Span.new(from: from - DAYS, to: from - 1))
      end
    end
  end
end
