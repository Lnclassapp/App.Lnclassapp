# 🧠 DOMAINE · Figement du sujet d'une séance au démarrage
# ADR : 0153
module UseCases
  module Classroom
    class FreezeStudyRoomSubject
      Outcome = Data.define(:frozen_now)

      def initialize(policy:, subjects:, clock:)
        @policy = policy
        @subjects = subjects
        @clock = clock
      end

      # Idempotent : la première lecture ou écriture à partir du début fige la version ; les suivantes la retrouvent telle quelle.
      def call(session_id:, access:)
        return Shared::Result.failure(:forbidden) unless @policy.call(access)

        @subjects.locked(session_id:) do |state|
          next Shared::Result.failure(:not_found) unless state

          now = @clock.call
          next Shared::Result.failure(:unavailable) if now < state.window.starts_at
          next Shared::Result.success(Outcome.new(frozen_now: false)) if state.frozen

          @subjects.freeze(session_id:, at: now)
          Shared::Result.success(Outcome.new(frozen_now: true))
        end
      end
    end
  end
end
