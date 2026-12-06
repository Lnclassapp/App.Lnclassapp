# 🔌 INFRA · Repositories::Classroom::SessionDaysRepository
# Rôle : jours de séance d'un enseignant dans une classe, une ligne par jour ; remplacer = supprimer puis insérer
# ADR  : 0072
module Repositories
  module Classroom
    class SessionDaysRepository
      include Ports::Classroom::SessionDaysRepositoryPort

      def for(teacher_id:, classroom_id:)
        Entities::Classroom::SessionDays.new(weekdays: scope(teacher_id, classroom_id).order(:weekday).pluck(:weekday))
      end

      # Verrouille la déclaration de la classe pour sérialiser les remplacements, y compris quand la liste est vide.
      # Une déclaration supprimée entre la policy et l'écriture est un refus (B-021).
      def replace(teacher_id:, classroom_id:, weekdays:, at:)
        days = Entities::Classroom::SessionDays.new(weekdays:).weekdays
        Orm::ClassroomSessionDay.transaction(requires_new: true) do
          declaration = Orm::TeacherClassroom.where(teacher_id:, classroom_id:).lock.pick(:id)
          next false unless declaration

          scope(teacher_id, classroom_id).delete_all
          Orm::ClassroomSessionDay.insert_all(days.map { |weekday| { teacher_id:, classroom_id:, weekday:, created_at: at } }) if days.any?
          true
        end
      rescue ActiveRecord::InvalidForeignKey
        false
      end

      private

      def scope(teacher_id, classroom_id) = Orm::ClassroomSessionDay.where(teacher_id:, classroom_id:)
    end
  end
end
