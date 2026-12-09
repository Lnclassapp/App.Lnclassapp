# 🔌 INFRA · Repositories::Classroom::StudyRoomClosingRepository
# Rôle : clôture d'une séance sous le même verrou que l'écriture des copies ; fige les copies à l'échéance
# ADR  : 0153
module Repositories
  module Classroom
    class StudyRoomClosingRepository
      State = Data.define(:window, :closed)

      def locked(session_id:, &)
        Orm::StudyRoomSession.transaction do
          session = Orm::StudyRoomSession.lock.find_by(id: session_id)
          next yield nil unless session

          yield State.new(window: Entities::Classroom::StudyRoomWindow.new(starts_at: session.starts_at, ends_at: session.ends_at),
                          closed: session.closed_at.present?)
        end
      end

      def close(session_id:, at:)
        Orm::StudyRoomCopy.where(study_room_session_id: session_id, frozen_at: nil).update_all(frozen_at: at)
        Orm::StudyRoomSession.where(id: session_id).update_all(closed_at: at)
      end
    end
  end
end
