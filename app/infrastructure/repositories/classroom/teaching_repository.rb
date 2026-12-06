# 🔌 INFRA · Repositories::Classroom::TeachingRepository
# Rôle : déclarations d'enseignement (teacher_classrooms), idempotentes ; les retirer efface d'abord les jours de séance liés
# ADR  : 0030, 0071, 0072, 0094
module Repositories
  module Classroom
    class TeachingRepository
      include Ports::Classroom::TeachingRepositoryPort

      def declare(teacher_id:, classroom_id:, at:)
        inserted = Orm::TeacherClassroom.insert({ teacher_id:, classroom_id:, created_at: at },
                                                unique_by: %i[teacher_id classroom_id])
        inserted.length.zero? ? :already : :created
      end

      # ADR-0072 §4.2 : la clé composite (RESTRICT) des jours de séance refuserait le retrait ; ils partent d'abord.
      def withdraw(teacher_id:, classroom_id:)
        withdraw_declarations(teacher_id:, classroom_ids: [ classroom_id ])
        true
      end

      def classroom_ids_for(teacher_id:, school_id: nil)
        scope = Orm::TeacherClassroom.where(teacher_id:)
        scope = scope.where(classroom_id: Orm::Classroom.where(school_id:).select(:id)) if school_id
        scope.order(:classroom_id).pluck(:classroom_id)
      end

      def withdraw_all_in_school(teacher_id:, school_id:)
        withdraw_declarations(teacher_id:, classroom_ids: Orm::Classroom.where(school_id:).select(:id))
      end

      private

      # Même ordre de verrouillage que SessionDaysRepository#replace. Les jours partent ensuite pour respecter la clé composite.
      def withdraw_declarations(teacher_id:, classroom_ids:)
        Orm::TeacherClassroom.transaction do
          declarations = Orm::TeacherClassroom.where(teacher_id:, classroom_id: classroom_ids)
          locked_ids = declarations.order(:classroom_id).lock.pluck(:classroom_id)
          Orm::ClassroomSessionDay.where(teacher_id:, classroom_id: locked_ids).delete_all
          declarations.where(classroom_id: locked_ids).delete_all
        end
      end
    end
  end
end
