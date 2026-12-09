# 🔌 INFRA · Repositories::Classroom::StudyRoomClosingRepository
# Rôle : clôture d'une séance sous le même verrou que l'écriture des copies ; fige les copies à l'échéance et rend les élèves qui en ont une (study_room_session_completed)
# ADR  : 0153
module Repositories
  module Classroom
    class StudyRoomClosingRepository
      State = Data.define(:window, :closed)
      # Un élève qui a rendu une copie : de quoi écrire study_room_session_completed (genre et taille de la salle, jamais le titre).
      Completion = Data.define(:student_id, :school_id, :classroom_id, :kind, :size)

      def locked(session_id:, &)
        Orm::StudyRoomSession.transaction do
          session = Orm::StudyRoomSession.lock.find_by(id: session_id)
          next yield nil unless session

          yield State.new(window: Entities::Classroom::StudyRoomWindow.new(starts_at: session.starts_at, ends_at: session.ends_at),
                          closed: session.closed_at.present?)
        end
      end

      # → [Completion] : un par élève qui a une copie de la séance (rendue avant l'échéance ou figée à l'échéance).
      def close(session_id:, at:)
        Orm::StudyRoomCopy.where(study_room_session_id: session_id, frozen_at: nil).update_all(frozen_at: at)
        Orm::StudyRoomSession.where(id: session_id).update_all(closed_at: at)
        completions(Orm::StudyRoomSession.find(session_id))
      end

      private

      def completions(session)
        classroom = session.classroom
        size = session.participations.where(removed_at: nil).count
        Orm::StudyRoomCopy.where(study_room_session_id: session.id).distinct.pluck(:student_id).map do |student_id|
          Completion.new(student_id:, school_id: classroom&.school_id, classroom_id: session.classroom_id, size: [ size, 1 ].max,
                         kind: classroom ? "classroom" : "private")
        end
      end
    end
  end
end
