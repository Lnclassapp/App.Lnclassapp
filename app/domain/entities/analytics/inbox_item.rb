# 🧠 DOMAINE · Entities::Analytics::InboxItem
# Rôle : une ligne de « À traiter » de l'accueil de l'équipe : un signalement des Révisions, un enseignant sans code en attente, une demande de suppression ; Ruby pur
# ADR  : XXXX (événements d'usage v2) · UDR : XXXX (cockpit de l'équipe) ; port : Ports::Analytics::TeamInboxReadPort
module Entities
  module Analytics
    # kind : une des KINDS ; reference : identifiant public de l'objet à traiter (le lien vers son écran se construit en delivery) ;
    # account : libellé du compte concerné (déjà affichable) ; since : depuis quand l'objet attend.
    class InboxItem < Data.define(:kind, :reference, :account, :since)
      KINDS = %i[study_room_report pending_teacher deletion_request].freeze

      # Les plus anciennes d'abord (l'ancienneté fait l'ordre du jour).
      def self.oldest_first(items) = items.sort_by(&:since)

      def initialize(kind:, reference:, account:, since:)
        raise ArgumentError, "sorte de ligne inconnue : #{kind.inspect}" unless KINDS.include?(kind)

        super
      end

      # Jours entiers d'attente à `now`, jamais négatifs.
      def age_days(now) = [ ((now - since) / 86_400).floor, 0 ].max
    end
  end
end
