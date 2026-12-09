# 🔌 INFRA · Repositories::Classroom::StudyRoomCopyRepository
# Rôle : écrit la copie d'un participant sous le verrou de la séance ; l'état (fenêtre, participation, clôture, version) est lu sous ce même verrou
# ADR  : 0153
module Repositories
  module Classroom
    class StudyRoomCopyRepository
      State = Data.define(:window, :participant, :closed, :revision, :question_keys)

      def locked(session_id:, student_id:, &)
        Orm::StudyRoomSession.transaction do
          session = Orm::StudyRoomSession.lock.find_by(id: session_id)
          subject = session&.subject
          next yield nil unless subject

          copy = session.copies.find_by(student_id:)
          participation = session.participations.find_by(student_id:)
          yield State.new(window: Entities::Classroom::StudyRoomWindow.new(starts_at: session.starts_at, ends_at: session.ends_at),
                          participant: participation.present? && participation.removed_at.nil?, closed: session.closed_at.present?,
                          revision: copy&.revision.to_i, question_keys: subject.questions.pluck("key"))
        end
      end

      def store(session_id:, student_id:, revision:, answers:, at:)
        copy = Orm::StudyRoomCopy.find_or_initialize_by(study_room_session_id: session_id, student_id:)
        copy.update!(answers:, revision:, saved_at: at)
      end
    end
  end
end
