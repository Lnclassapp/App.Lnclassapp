# 🧠 DOMAINE · Policies::Classroom::FollowAssignmentPolicy
# Rôle : suivre un exercice assigné (comptes et retardataires nommés) : l'enseignant de la classe qui enseigne la matière du devoir, et l'équipe
# ADR  : 0028, 0072, 0094
module Policies
  module Classroom
    class FollowAssignmentPolicy
      def call(actor:, classroom:, assignment_material_id:, teacher_material_ids:)
        access = classroom_access(actor:, classroom:)
        return access if !access.success? || actor.team?
        return access if assignment_material_id && Array(teacher_material_ids).include?(assignment_material_id)

        Shared::Result.failure(:forbidden)
      end

      # Garde de la classe, avant la lecture du devoir. Les listes filtrent ensuite les matières de chaque enseignant.
      def classroom_access(actor:, classroom:)
        return Shared::Result.failure(:forbidden) if actor.nil?
        return Shared::Result.success if actor.team?
        return Shared::Result.success if ClassroomTeacher.teaches?(actor, classroom)
        return ClassroomTeacher::OTHER_SCHOOL if ClassroomTeacher.elsewhere?(actor, classroom)

        Shared::Result.failure(:forbidden)
      end
    end
  end
end
