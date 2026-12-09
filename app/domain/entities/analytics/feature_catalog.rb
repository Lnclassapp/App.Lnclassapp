# 🧠 DOMAINE · Entities::Analytics::FeatureCatalog
# Rôle : quel événement du journal compte comme un usage de quelle fonctionnalité (liste fermée, une fonctionnalité par événement) ; Ruby pur
# ADR  : XXXX (événements d'usage v2) §4.2 · UDR : XXXX (cockpit de l'équipe) § Fonctionnalités
module Entities
  module Analytics
    module FeatureCatalog
      # Hors liste, volontairement : `study_room_reported` (un signalement n'est pas un usage), `push_sent` (envoi du système),
      # `push_opted_out` (le contraire d'un usage), `exercise_abandoned` (déjà couvert par `exercise_started`).
      EVENTS = {
        assignments: %w[assignment_created followup_viewed reminder_sent remediation_assigned],
        practice: %w[exercise_started exercise_completed correction_opened],
        revision_sheets: %w[revision_sheet_opened notion_practice_started notion_practice_completed],
        study_rooms: %w[study_room_created study_room_joined study_room_session_completed],
        offline_copies: %w[offline_copy_downloaded offline_copy_synced],
        notifications: %w[push_opened],
        announcements: %w[announcement_published announcement_viewed]
      }.each_value(&:freeze).freeze

      FEATURE_OF = EVENTS.flat_map { |feature, names| names.map { [ it, feature ] } }.to_h.freeze

      module_function

      # → Symbol de Feature::ALL, ou nil pour un événement qui n'est l'usage d'aucune fonctionnalité.
      def feature_for(event_name) = FEATURE_OF[event_name]

      def events_for(feature) = EVENTS.fetch(feature)
    end
  end
end
