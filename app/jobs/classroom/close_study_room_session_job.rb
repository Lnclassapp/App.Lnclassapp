# 🔌 INFRASTRUCTURE · Classroom::CloseStudyRoomSessionJob
# Rôle : à l'échéance d'une séance, fige les copies reçues ; idempotent, peut tourner en retard ou plusieurs fois sans rien changer à l'heure retenue ; lit le Result de la clôture
# ADR  : 0153
module Classroom
  class CloseStudyRoomSessionJob < ApplicationJob
    class Failed < StandardError; end

    discard_on ActiveJob::DeserializationError

    # Exécuté avant l'échéance (séance prolongée) : on se replanifie à l'échéance relue en base. Séance disparue : rien à clore, on le journalise (id seul).
    # Tout autre échec est levé pour que Solid Queue le voie et le rejoue.
    def perform(session_id)
      result = UseCases::Classroom::CloseStudyRoomSession.new(sessions: Repositories::Classroom::StudyRoomClosingRepository.new,
                                                              event_log: Repositories::Analytics::EventLogRepository.new, clock: -> { Time.current })
                                                         .call(session_id:)
      return if result.success?

      case result.code
      when :unavailable then reschedule(session_id)
      when :not_found then Rails.logger.warn("[#{self.class.name}] session not found: session_id=#{session_id} code=not_found")
      else raise Failed, "study room closing failed: session_id=#{session_id} code=#{result.code}"
      end
    end

    private

    def reschedule(session_id)
      ends_at = Orm::StudyRoomSession.where(id: session_id).pick(:ends_at)
      return Rails.logger.warn("[#{self.class.name}] session not found: session_id=#{session_id} code=not_found") unless ends_at

      retry_job(wait_until: ends_at)
    end
  end
end
