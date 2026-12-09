# 🔌 INFRA · Repositories::Classroom::StudyRoomPurgeRepository
# Rôle : supprime copies, sujets figés, corrigés et notes des séances terminées avant une date ; les séances, leurs participations et leur Récré restent
# ADR  : 0153
module Repositories
  module Classroom
    class StudyRoomPurgeRepository
      include Ports::Classroom::StudyRoomPurgeRepositoryPort

      def purge_before(cutoff:)
        ids = Orm::StudyRoomSession.where(ends_at: ...cutoff).select(:id)
        Orm::StudyRoomSession.transaction do
          { grades: Orm::StudyRoomGrade.where(study_room_session_id: ids).delete_all, answer_keys: Orm::StudyRoomAnswerKey.where(study_room_session_id: ids).delete_all,
            copies: Orm::StudyRoomCopy.where(study_room_session_id: ids).delete_all, subjects: Orm::StudyRoomSubject.where(study_room_session_id: ids).delete_all }
        end
      end
    end
  end
end
