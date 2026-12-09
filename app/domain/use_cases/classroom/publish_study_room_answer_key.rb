# 🧠 DOMAINE · Publication du corrigé manuel d'une séance
# Rôle : l'organisateur ou un correcteur publie une seule fois, après la clôture ; jamais sur un sujet corrigé automatiquement
# ADR  : 0153
module UseCases
  module Classroom
    class PublishStudyRoomAnswerKey
      MAX_TEXT = 2_000

      def initialize(policy:, results:, clock:)
        @policy = policy
        @results = results
        @clock = clock
      end

      # entries : { clé de question => texte du corrigé }. → :not_found, :forbidden, :unavailable (avant la clôture), :expired, :conflict (déjà publié), :invalid.
      def call(session_id:, viewer:, entries:)
        @results.locked(session_id:, viewer:) do |state|
          next Shared::Result.failure(:not_found) unless state&.subject

          grant = @policy.call(viewer, state)
          next Shared::Result.failure(:forbidden) unless grant&.publishing

          now = @clock.call
          next Shared::Result.failure(:unavailable) unless state.window.state(now) == :closed
          next Shared::Result.failure(:expired) if Entities::Classroom::StudyRoomRetention.expired?(state.window.ends_at, now)
          next Shared::Result.failure(:conflict) if state.key_published

          cleaned = clean(entries, state.question_keys)
          next Shared::Result.failure(:invalid) unless cleaned

          @results.publish_key(session_id:, entries: cleaned, viewer:, at: now)
          Shared::Result.success
        end
      end

      private

      def clean(entries, keys)
        return unless entries.is_a?(Hash) && entries.keys.all? { keys.include?(it) } && entries.values.all? { it.is_a?(String) && it.length <= MAX_TEXT }

        cleaned = entries.transform_values(&:strip).reject { |_, text| text.empty? }
        cleaned if cleaned.any?
      end
    end
  end
end
