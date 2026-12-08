# 🧠 DOMAINE · Écriture d'une copie pendant la fenêtre de la séance
# ADR : 0153
module UseCases
  module Classroom
    class SaveStudyRoomCopy
      Outcome = Data.define(:stored, :revision)
      MAX_TEXT = 2_000
      MAX_ITEMS = 20

      def initialize(policy:, copies:, clock:)
        @policy = policy
        @copies = copies
        @clock = clock
      end

      # La décision se prend sous le verrou de la séance : l'heure, la participation et la version sont lues au même instant que l'écriture.
      def call(session_id:, student_id:, revision:, answers:)
        return Shared::Result.failure(:invalid) unless revision.is_a?(Integer) && revision >= 0 && answers.is_a?(Hash)

        @copies.locked(session_id:, student_id:) do |state|
          next Shared::Result.failure(:not_found) unless state
          next Shared::Result.failure(:forbidden) unless @policy.call(state)

          now = @clock.call
          next Shared::Result.failure(:expired) if state.closed || !state.window.open?(now)
          next Shared::Result.failure(:invalid) unless well_formed?(answers, state.question_keys)
          next Shared::Result.success(Outcome.new(stored: false, revision: state.revision)) if revision <= state.revision

          @copies.store(session_id:, student_id:, revision:, answers:, at: now)
          Shared::Result.success(Outcome.new(stored: true, revision:))
        end
      end

      private

      def well_formed?(answers, keys)
        answers.size <= keys.size && answers.all? { |key, value| keys.include?(key) && valid_value?(value) }
      end

      def valid_value?(value)
        case value
        when String then value.length <= MAX_TEXT
        when Array then value.size <= MAX_ITEMS && value.all? { it.is_a?(String) && it.length <= MAX_TEXT }
        when Hash then value.size <= MAX_ITEMS && value.all? { |key, text| key.is_a?(String) && key.length <= 40 && text.is_a?(String) && text.length <= MAX_TEXT }
        else false
        end
      end
    end
  end
end
