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
      sources = Queries::Classroom::StudyRoomPilotQuery.new.call(actor: current_actor).order(:name).filter_map do |room|
        source = query.call(classroom: room, course_slug: params[:course_slug], sheet_key: params[:sheet],
                            exercise_public_id: nil, actor: current_actor)
        [ room, source ] if source
      end
      @targets = sources
      # Lot X : les salles privées de l'élève, avec la source de sa première classe pilote qui reçoit cette fiche.
      @private_targets = sources.empty? ? [] : Queries::Classroom::PrivateStudyRoomsQuery.new.call(actor: current_actor).order(:name).map { |room| [ room, sources.first.last ] }
    end
  end
end
