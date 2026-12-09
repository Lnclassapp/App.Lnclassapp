# 🔌 INFRA · Repositories::Classroom::StudyRoomSubjectRepository
# Rôle : fige le sujet d'une séance sous le verrou de la séance ; une seule version par séance
# ADR  : 0153
module Repositories
  module Classroom
    class StudyRoomSubjectRepository
      State = Data.define(:window, :frozen)

      def locked(session_id:, &)
        Orm::StudyRoomSession.transaction do
          session = Orm::StudyRoomSession.lock.find_by(id: session_id)
          next yield nil unless session

          yield State.new(window: Entities::Classroom::StudyRoomWindow.new(starts_at: session.starts_at, ends_at: session.ends_at),
                          frozen: Orm::StudyRoomSubject.exists?(study_room_session_id: session_id))
        end
      end

      def freeze(session_id:, at:)
        session = Orm::StudyRoomSession.find(session_id)
        built = Queries::Classroom::StudyRoomSubjectBuilder.new.call(session)
        Orm::StudyRoomSubject.create!(study_room_session: session, questions: built.questions, corrections: built.corrections, frozen_at: at)
      end
    end
  end
end
