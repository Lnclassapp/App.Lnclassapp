# 🔌 INFRA · Ne sélectionne que des exercices publiés de la feuille et du niveau de la classe
# ADR : 0153
module Queries
  module Classroom
    class StudyRoomLessonSourceQuery
      Source = Data.define(:course, :sheet, :exercise_public_ids)

      def call(classroom:, course_slug:, sheet_key:, exercise_public_id:, actor:)
        course = Orm::Course.find_by(slug: course_slug, status: "published", level_id: classroom.level_id)
        return unless course && (course.series_id.nil? || course.series_id == classroom.series_id)

        only = [ exercise_public_id ] if exercise_public_id.present?
        sheet = Catalog::PrepareSheetsQuery.new.call(course_slug:, actor:, only:).sheet(sheet_key)
        return unless sheet && sheet.exercises.any?

        Source.new(course:, sheet:, exercise_public_ids: sheet.exercises.map(&:public_id))
      end
    end
  end
end
