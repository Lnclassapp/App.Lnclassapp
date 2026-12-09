# 🧠 DOMAINE · Entities::Analytics::StudyRoomFact
# Rôle : construit un fait d'usage des Révisions (salle créée, rejointe, séance terminée, message signalé) : genre de salle fermé, taille entière, jamais de nom ni de texte ; Ruby pur
# ADR  : ADR-XXXX-evenements-d-usage-v2 (§4.2, §4.3) · propriétés : docs/chantiers/pilotage-produit/evenements.md §3
module Entities
  module Analytics
    module StudyRoomFact
      NAMES = %w[study_room_created study_room_joined study_room_session_completed study_room_reported].freeze
      # Salle de la classe (officielle) ou salle privée d'un élève ; la salle d'un enseignant invité n'écrit rien.
      KINDS = %w[classroom private].freeze

      # → Entities::Analytics::Event ; refuse (ArgumentError) un nom, un genre ou une taille hors liste : un appelant fautif ne
      # peut pas écrire une valeur libre. `size` : nombre de membres (entier d'au moins 1), absent pour un signalement.
      def self.event(name:, user_id:, school_id:, kind:, at:, dedup_key:, classroom_id: nil, size: nil, role: "student")
        raise ArgumentError, "fait des Révisions inconnu : #{name.inspect}" unless NAMES.include?(name)
        raise ArgumentError, "genre de salle inconnu : #{kind.inspect}" unless KINDS.include?(kind)
        raise ArgumentError, "taille de salle invalide : #{size.inspect}" unless size.nil? || (size.is_a?(Integer) && size >= 1)

        Event.new(name:, user_id:, role:, school_id:, classroom_id:, occurred_at: at, dedup_key:,
                  properties: { kind:, size: }.compact)
      end
    end
  end
end
