# 🌐 DELIVERY · Classroom::ClassroomLinkSharesController
# Rôle : « Partager sur WhatsApp » du lien de la classe : écrit class_link_shared (canal whatsapp, genre classroom) puis 303 vers WhatsApp ; le message est celui du serveur
# ADR  : 0063, 0085 (§4.1), ADR-XXXX-evenements-d-usage-v2 (§4.1, §6) · UDR : 0081 (§3.6), accueil-enseignant-actions (§3.5) · ManageClassroomMembersPolicy comme « Changer le lien » (autre classe : 404, élève : 403)
module Classroom
  class ClassroomLinkSharesController < AuthenticatedController
    include RecordsUsage

    allow_roles :teacher, :school_admin, :team

    def create
      classroom = Queries::Classroom::ClassroomHeaderQuery.new.call(public_id: params[:public_id])
      return render_not_found if classroom.nil? || classroom.status != "active"

      render_result Policies::Classroom::ManageClassroomMembersPolicy.new.call(actor: current_actor, classroom:),
                    success: ->(_) { share(classroom) }
    end

    private

    def share(classroom)
      outbound_share.link(actor: current_actor, kind: "classroom", classroom_id: classroom.id)
      redirect_to_whatsapp(t("classroom.classrooms.link.whatsapp_message", classroom: classroom.name, url: join_classroom_url(classroom.link_token)))
    end
  end
end
