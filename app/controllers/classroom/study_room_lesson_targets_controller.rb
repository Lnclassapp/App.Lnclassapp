# 🌐 DELIVERY · Choix d'une classe pilote depuis une feuille de leçon
# ADR : 0153
module Classroom
  class StudyRoomLessonTargetsController < AuthenticatedController
    include ReadsOwnLevel
    allow_roles :student, :teacher

    def show
      no_store
      return if refuse_out_of_level(course_slug: params[:course_slug]) || refuse_out_of_material(course_slug: params[:course_slug])

      query = Queries::Classroom::StudyRoomLessonSourceQuery.new
      @targets = Queries::Classroom::StudyRoomPilotQuery.new.call(actor: current_actor).order(:name).filter_map do |room|
        source = query.call(classroom: room, course_slug: params[:course_slug], sheet_key: params[:sheet],
                            exercise_public_id: nil, actor: current_actor)
        [ room, source ] if source
      end
    end
  end
end
