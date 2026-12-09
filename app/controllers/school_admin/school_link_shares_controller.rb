# 🌐 DELIVERY · SchoolAdmin::SchoolLinkSharesController
# Rôle : « Partager sur WhatsApp » du lien d'invitation des enseignants : écrit class_link_shared (canal whatsapp, genre school) puis 303 vers WhatsApp ; le message est celui du serveur
# ADR  : 0071, 0083 (§4.1), ADR-XXXX-evenements-d-usage-v2 (§4.1, §6) · UDR : 0056, 0079 (§3.7) · l'établissement est celui du compte, jamais un paramètre
module SchoolAdmin
  class SchoolLinkSharesController < BaseController
    include RecordsUsage

    def create
      school = Queries::School::OwnSchoolQuery.new.call(school_id: current_actor.school_id)
      outbound_share.link(actor: current_actor, kind: "school")
      redirect_to_whatsapp(t("school_admin.schools.link.share_message", school: school.name, link: teacher_invite_link_url(school.direction_invite_token)))
    end
  end
end
