# 🌐 DELIVERY · Classroom::AssignmentRemindersController
# Rôle : « Relancer les N sur WhatsApp » : écrit reminder_sent puis 303 vers WhatsApp ; le message est celui du serveur, aucune destination n'est lue des paramètres
# ADR  : 0063, ADR-XXXX-evenements-d-usage-v2 (§4.1, §6) · UDR : accueil-enseignant-actions (§3.7) · même garde que le suivi d'un devoir (classe, puis matière) ; sans élève à relancer, retour au suivi sans rien écrire
module Classroom
  class AssignmentRemindersController < AuthenticatedController
    include RecordsUsage

    allow_roles :teacher
    # Au-delà de 10 relances par minute et par enseignant : 429 sans corps, rien n'est écrit ni redirigé.
    rate_limit to: 10, within: 1.minute, only: :create, by: -> { current_actor.user_id }, with: -> { head :too_many_requests }

    def create
      @classroom = Queries::Classroom::ClassroomHeaderQuery.new.call(public_id: params[:classroom_public_id])
      return render_not_found if @classroom.nil? || @classroom.status == "archived"

      policy = Policies::Classroom::FollowAssignmentPolicy.new
      render_result policy.classroom_access(actor: current_actor, classroom: @classroom), success: ->(_) { remind(policy) }
    end

    private

    def remind(policy)
      query = Queries::Classroom::AssignmentFollowUpQuery.new
      assignment = { classroom_public_id: @classroom.public_id, public_id: params[:public_id] }
      assignment_id, material_id = query.access_fields(**assignment)
      return render_not_found if assignment_id.nil?

      teacher_material_ids = Queries::Classroom::ClassroomOverviewQuery.teacher_material_ids(current_actor.user_id, @classroom.school_id)
      access = policy.call(actor: current_actor, classroom: @classroom, assignment_material_id: material_id, teacher_material_ids:)
      return render_forbidden unless access.success?

      follow_up = query.call(**assignment, material_id:)
      return render_not_found if follow_up.nil?
      return redirect_to(classroom_assignment_path(@classroom.public_id, follow_up.public_id), status: :see_other) if follow_up.pending_students.empty?

      outbound_share.reminder(actor: current_actor, assignment_id: follow_up.id, count: follow_up.pending_students.size, classroom_id: @classroom.id)
      redirect_to_whatsapp(message(follow_up))
    end

    # Le texte du lien d'aujourd'hui, sans aucun nom d'élève : devoir, échéance et lien de l'exercice.
    def message(follow_up)
      key = follow_up.due_on ? "assessment.comprehension.remind.message" : "assessment.comprehension.remind.message_no_due"
      t(key, classroom: @classroom.name, exercise: follow_up.exercise_title,
             due: (I18n.l(follow_up.due_on, format: :due_short) if follow_up.due_on), link: exercise_url(follow_up.exercise_public_id))
    end
  end
end
