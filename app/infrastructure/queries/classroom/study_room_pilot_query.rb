# 🔌 INFRA · Queries::Classroom::StudyRoomPilotQuery
# Rôle : classes du pilote accessibles à l’acteur et options de configuration de l’équipe
# ADR : 0153 · UDR : 0197
module Queries
  module Classroom
    class StudyRoomPilotQuery
      def self.current_classrooms
        Orm::Classroom.where(status: "active", school_year: Entities::Classroom::SchoolYear.current(Date.current))
                      .joins(:school).where(schools: { status: "active" })
      end

      def call(actor:)
        scope = self.class.current_classrooms.joins(:level)
        scope = scope.where(classrooms: { study_room_pilot: true }).or(scope.where(levels: { study_room_pilot: true }))

        case actor&.role
        when :student
          scope.joins(:classroom_students).where(classroom_students: { student_id: actor.user_id, left_at: nil })
        when :teacher
          school_ids = Orm::TeacherSchool.where(teacher_id: actor.user_id, school_id: actor.school_id).select(:school_id)
          scope.where(school_id: school_ids).joins(:teacher_classrooms).where(teacher_classrooms: { teacher_id: actor.user_id })
        else
          scope.none
        end
      end
    end
  end
end
