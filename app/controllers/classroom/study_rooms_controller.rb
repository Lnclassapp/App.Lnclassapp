# 🌐 DELIVERY · Classroom::StudyRoomsController
# Rôle : ouvrir l’accueil de Salle de révision aux élèves et professeurs éligibles au pilote
# ADR : 0153 · UDR : 0197
module Classroom
  class StudyRoomsController < AuthenticatedController
    allow_roles :student, :teacher

    def show
      @classrooms = Queries::Classroom::StudyRoomPilotQuery.new.call(actor: current_actor).order(:name).to_a
      render_not_found if @classrooms.empty?
    end
  end
end
