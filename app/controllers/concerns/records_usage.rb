# 🌐 DELIVERY · RecordsUsage — écrit un fait d'usage du pilotage depuis un contrôleur, une fois l'accès autorisé
# Rôle : consultation (followup_viewed) et lien sortant (reminder_sent, class_link_shared) : monte les use cases Analytics::RecordView et Analytics::RecordOutboundShare
# ADR  : ADR-XXXX-evenements-d-usage-v2 (§4.1, §4.3 : jamais avant l'autorisation ; §6 : la destination d'un lien est calculée par le serveur)
module RecordsUsage
  extend ActiveSupport::Concern

  private

  # À appeler APRÈS l'autorisation : un accès refusé n'écrit rien. Le résultat n'est pas lu : la page ne dépend pas du journal.
  def record_followup_view(object:, object_id:, classroom_id:, assignment_id: nil)
    UseCases::Analytics::RecordView.new(event_log: Repositories::Analytics::EventLogRepository.new,
                                        policy: Policies::Analytics::RecordUsagePolicy.new, clock: Time.zone)
                                   .call(actor: current_actor, object:, object_id:, classroom_id:, assignment_id:)
  end

  def outbound_share
    UseCases::Analytics::RecordOutboundShare.new(event_log: Repositories::Analytics::EventLogRepository.new,
                                                 policy: Policies::Analytics::RecordUsagePolicy.new, clock: Time.zone)
  end

  # Écrit puis redirige (303) vers WhatsApp : le texte vient du serveur, jamais d'un paramètre (pas de redirection ouverte).
  def redirect_to_whatsapp(text)
    redirect_to helpers.whatsapp_share_url(text), allow_other_host: true, status: :see_other
  end
end
