# 🌐 DELIVERY · Classroom::StudentClassroomsController
# Rôle : « Ma classe » de l'élève (CL-22, CL-10 volet élève) : sa classe, les cours assignés, ses devoirs reçus en feuilles (un envoi, une feuille) et ses exercices traités
# ADR  : 0026, 0028, 0040 · UDR : 0006, 0011, 0076 · jamais la liste nominative ; sans classe active, l'accueil qui propose d'en choisir une
module Classroom
  class StudentClassroomsController < AuthenticatedController
    include RecordsBehavior

    allow_roles :student

    def show
      @classroom = Queries::Classroom::StudentClassroomQuery.new.call(student_id: current_actor.user_id)
      return redirect_to student_home_path if @classroom.nil?

      @header = Queries::Classroom::ClassroomHeaderQuery.new.call(public_id: @classroom.public_id)
      render_result Policies::Classroom::ReadClassroomPolicy.new.call(actor: current_actor, classroom: @header),
                    success: ->(_access) { render_show }
    end

    private

    # Les devoirs reçus (un envoi, une feuille) ne se lisent qu'une fois la lecture de la classe accordée : jamais ceux d'une autre classe.
    def render_show
      @assigned_sheets = Queries::Classroom::StudentAssignedSheetsQuery.new.call(actor: current_actor)
      # suivi-classe-lecon §3.3 : le même exercice que sur la page de résultat et dans la leçon, pour chaque fiche à revoir.
      @remediation_proposals = Queries::Assessment::RemediationProposalsQuery.new.call(student_id: current_actor.user_id)
      @practice = empty_classroom?
      record_empty_state if @practice
      render :show
    end

    # Rien à faire ni à lire : la vue n'a plus que « Entraîne-toi seul » (la vue lit @practice, cette même condition). Écrit empty_state_seen (écran
    # student_classroom), une fois par jour ; la page ne dépend pas du journal (ADR-XXXX-evenements-d-usage-v2 §4.2).
    def empty_classroom?
      @assigned_sheets.empty? && @classroom.pending_gaps.empty? && @classroom.treated_exercises.empty? && @classroom.courses.empty?
    end

    def record_empty_state = behavior.empty_state_seen(actor: current_actor, screen: "student_classroom")
  end
end
