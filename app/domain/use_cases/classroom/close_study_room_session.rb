# 🧠 DOMAINE · Clôture d'une séance : fige les copies reçues, une seule fois
# ADR : 0153
module UseCases
  module Classroom
    class CloseStudyRoomSession
      Outcome = Data.define(:closed_now)

      def initialize(sessions:, clock:)
        @sessions = sessions
        @clock = clock
      end

      # Idempotente : le job peut tourner en retard ou plusieurs fois. L'heure retenue est toujours l'échéance, pas l'heure d'exécution.
      def call(session_id:)
        @sessions.locked(session_id:) do |state|
          next Shared::Result.failure(:not_found) unless state
          next Shared::Result.failure(:unavailable) if @clock.call < state.window.ends_at
          next Shared::Result.success(Outcome.new(closed_now: false)) if state.closed

          @sessions.close(session_id:, at: state.window.ends_at)
          Shared::Result.success(Outcome.new(closed_now: true))
        end
      end
    end
  end
end
