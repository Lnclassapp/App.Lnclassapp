# 🔌 INFRA · Repositories::Classroom::StudyRoomPilotRepository
# Rôle : modifier une cible du pilote et journaliser la configuration dans la même transaction
# ADR : 0153
module Repositories
  module Classroom
    class StudyRoomPilotRepository
      def set(scope:, key:, enabled:, actor_id:)
        relation = scope == "level" ? Orm::Level.where(slug: key) : current_classroom(key)
        relation.transaction do
          target = relation.lock("FOR UPDATE OF #{relation.table_name}").first
          next ::Shared::Result.failure(:not_found) unless target

          if target.study_room_pilot != enabled
            target.update!(study_room_pilot: enabled)
            Identity::AuditLogRepository.new.record(action: "study_room.pilot_changed", actor_id:, at: Time.current,
                                                      subject_type: target.class.name.demodulize, subject_id: target.id,
                                                      metadata: { enabled: })
          end
          ::Shared::Result.success
        end
      end

      private

      def current_classroom(public_id)
        Queries::Classroom::StudyRoomPilotQuery.current_classrooms.where(public_id:)
      end
    end
  end
end
