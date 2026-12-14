# 🧠 DOMAINE · Entities::Analytics::UserInterview
# Rôle : le suivi d'un utilisateur par l'équipe : contacté, entretien fait, notes (2 000 caractères au plus) ; immuable
# ADR  : XXXX (temps passé et suivi des entretiens) · UDR : XXXX (onglet « Utilisateurs » du Cockpit)
module Entities
  module Analytics
    UserInterview = Data.define(:user_id, :contacted_at, :interviewed_at, :notes, :updated_by_id, :updated_at) do
      def initialize(user_id:, contacted_at: nil, interviewed_at: nil, notes: nil, updated_by_id: nil, updated_at: nil)
        super
      end

      def state
        return :interviewed if interviewed_at
        return :contacted if contacted_at

        :none
      end

      # Une date déjà posée n'est jamais réécrite : le premier contact et le premier entretien font foi.
      def contact(at:, by:) = with(contacted_at: contacted_at || at, updated_by_id: by, updated_at: at)

      # Un entretien fait suppose un contact : contacted_at est posé s'il est vide.
      def interview(at:, by:) = with(contacted_at: contacted_at || at, interviewed_at: interviewed_at || at, updated_by_id: by, updated_at: at)

      # → Result (success : le suivi mis à jour ; failure :invalid, errors[:notes] == :too_long, au-delà de MAX_NOTES)
      def write_notes(text, at:, by:)
        text = text.to_s
        return ::Shared::Result.failure(:invalid, errors: { notes: :too_long }) if text.length > UserInterview::MAX_NOTES

        ::Shared::Result.success(with(notes: text, updated_by_id: by, updated_at: at))
      end
    end
    UserInterview::MAX_NOTES = 2000
  end
end
