# 🌐 DELIVERY · SchoolAdmin::SchoolLinkSharesController
# Rôle : « Partager sur WhatsApp » du lien d'invitation des enseignants : écrit class_link_shared (canal whatsapp, genre school) puis 303 vers WhatsApp ; le message est celui du serveur, au prénom d'un enseignant de l'établissement si `teacher` le désigne
# ADR  : 0071, 0083 (§4.1), ADR-XXXX-evenements-d-usage-v2 (§4.1, §6) · UDR : 0056, 0079 (§3.7), accueil-direction-adoption-des-enseignants (§3.2) · l'établissement est celui du compte, jamais un paramètre ; `teacher` n'est qu'un identifiant lu dans cet établissement (404 sinon), jamais du texte
module SchoolAdmin
  class SchoolLinkSharesController < BaseController
    include RecordsUsage

    def create
      teacher = named_teacher
      return render_not_found if params[:teacher].present? && teacher.nil?

      school = Queries::School::OwnSchoolQuery.new.call(school_id: current_actor.school_id)
      outbound_share.link(actor: current_actor, kind: "school")
      link = teacher_invite_link_url(school.direction_invite_token)
      redirect_to_whatsapp(share_text(teacher, school, link))
    end

    private

    # Le prénom du message : un enseignant rattaché à cet établissement, non anonymisé (la définition de la page « Enseignants »).
    def named_teacher
      return if params[:teacher].blank?

      Queries::School::SchoolTeachersQuery.new.teacher(school_id: current_actor.school_id, public_id: params[:teacher].to_s)
    end

    def share_text(teacher, school, link)
      return t("school_admin.schools.link.share_message", school: school.name, link:) unless teacher

      t("school_admin.classrooms.adoption.send_link_message", first_name: teacher.first_name, link:)
    end
  end
end
