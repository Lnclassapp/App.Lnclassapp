# 🧠 DOMAINE · Clôture d'une séance : fige les copies reçues, une seule fois ; écrit study_room_session_completed pour chaque élève qui a rendu une copie
# ADR : 0153, ADR-XXXX-evenements-d-usage-v2 (§4.2 : genre et taille de la salle, jamais le titre ni la copie)
module UseCases
  module Classroom
    class CloseStudyRoomSession
      Outcome = Data.define(:closed_now)

      # event_log : Ports::Analytics::EventLogPort. Le dépôt rend, à la clôture, un élément par élève qui a rendu une copie
      # (student_id, school_id, classroom_id, kind, size) ; le job et la lecture d'une séance échue appellent le même use case.
      def initialize(sessions:, event_log:, clock:)
        @sessions = sessions
        @event_log = event_log
        @clock = clock
      end

      # Idempotente : le job peut tourner en retard ou plusieurs fois. L'heure retenue est toujours l'échéance, pas l'heure d'exécution.
      def call(session_id:)
        @sessions.locked(session_id:) do |state|
          next Shared::Result.failure(:not_found) unless state
          next Shared::Result.failure(:unavailable) if @clock.call < state.window.ends_at
          next Shared::Result.success(Outcome.new(closed_now: false)) if state.closed

          completions = @sessions.close(session_id:, at: state.window.ends_at)
          completions.each { record(session_id, it, state.window.ends_at) }
          Shared::Result.success(Outcome.new(closed_now: true))
        end
      end

      private

      # Une ligne par séance et par élève (clé src:<séance>:<élève>) ; un échec du journal ne rouvre pas la clôture.
      def record(session_id, completion, at)
        @event_log.record(event: Entities::Analytics::StudyRoomFact.event(
          name: "study_room_session_completed", user_id: completion.student_id, school_id: completion.school_id, kind: completion.kind,
          size: completion.size, classroom_id: completion.classroom_id, at:, dedup_key: "src:#{session_id}:#{completion.student_id}"
        ))
      end
    end
  end
end
