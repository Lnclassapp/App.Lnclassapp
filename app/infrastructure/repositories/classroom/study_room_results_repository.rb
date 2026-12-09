# 🔌 INFRA · Repositories::Classroom::StudyRoomResultsRepository
# Rôle : lit les rendus d'une séance terminée (copies, correction, corrigé manuel, notes par question) et écrit corrigé et notes sous le verrou de la séance, celui de la clôture
# ADR  : 0153
module Repositories
  module Classroom
    class StudyRoomResultsRepository
      include Ports::Classroom::StudyRoomResultsRepositoryPort

      State = Data.define(:window, :participation, :organizer_id, :organizer_invitation_id, :subject, :automatic, :key_published, :target_enrolled, :question_keys)
      Loaded = Data.define(:questions, :corrections, :copies, :key_entries, :grades)
      CopyRow = Data.define(:student_id, :public_id, :first_name, :last_name, :answers)
      GradeRow = Data.define(:mark, :question_points, :comment)

      def state(session_id:, viewer:, target_student_id: nil)
        session = Orm::StudyRoomSession.find_by(id: session_id)
        build_state(session, viewer, target_student_id)
      end

      def locked(session_id:, viewer:, target_student_id: nil, &)
        Orm::StudyRoomSession.transaction do
          session = Orm::StudyRoomSession.lock.find_by(id: session_id)
          yield build_state(session, viewer, target_student_id)
        end
      end

      def load(session_id:, copies:, corrections:, grades:)
        session = Orm::StudyRoomSession.find(session_id)
        subject = session.subject
        Loaded.new(questions: subject.questions, corrections: corrections ? subject.corrections : {}, copies: copies ? copy_rows(session) : [],
                   key_entries: session.answer_key&.entries || {}, grades: grade_rows(session, grades))
      end

      def publish_key(session_id:, entries:, viewer:, at:)
        Orm::StudyRoomAnswerKey.create!(study_room_session_id: session_id, entries:, published_at: at,
                                        published_by_id: (viewer.user_id unless viewer.invitation_id), published_by_invitation_id: viewer.invitation_id)
      end

      def store_grade(session_id:, student_id:, mark:, question_points:, comment:, viewer:)
        grade = Orm::StudyRoomGrade.find_or_initialize_by(study_room_session_id: session_id, student_id:)
        grade.update!(mark:, question_points:, comment:, graded_by_id: (viewer.user_id unless viewer.invitation_id), graded_by_invitation_id: viewer.invitation_id)
      end

      private

      def build_state(session, viewer, target_student_id)
        return unless session

        subject = session.subject
        State.new(window: Entities::Classroom::StudyRoomWindow.new(starts_at: session.starts_at, ends_at: session.ends_at),
                  participation: participation_of(session, viewer.student ? viewer.user_id : nil), organizer_id: session.organizer_id,
                  organizer_invitation_id: session.organizer_invitation_id, subject: subject.present?, automatic: session.course_id.present?,
                  key_published: session.answer_key.present?, target_enrolled: target_enrolled?(session, target_student_id),
                  question_keys: subject ? subject.questions.pluck("key") : [])
      end

      # :enrolled, :removed ou :none
      def participation_of(session, student_id)
        participation = student_id && session.participations.find_by(student_id:)
        return :none unless participation

        participation.removed_at ? :removed : :enrolled
      end

      def target_enrolled?(session, student_id)
        student_id.present? && session.participations.exists?(student_id:, removed_at: nil)
      end

      def copy_rows(session)
        enrolled = session.participations.where(removed_at: nil).select(:student_id)
        session.copies.where(student_id: enrolled).joins(:student).includes(:student).order("users.first_name", "users.last_name", :id).map do |copy|
          CopyRow.new(student_id: copy.student_id, public_id: copy.student.public_id, first_name: copy.student.first_name, last_name: copy.student.last_name, answers: copy.answers)
        end
      end

      def grade_rows(session, scope)
        return {} unless scope

        rows = scope == :all ? session.grades : session.grades.where(student_id: scope)
        rows.to_h { [ it.student_id, GradeRow.new(mark: it.mark, question_points: it.question_points, comment: it.comment) ] }
      end
    end
  end
end
