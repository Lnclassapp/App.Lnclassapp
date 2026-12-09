# 🌐 DELIVERY · Analytics::HelpRequestsController
# Rôle : « Besoin d'aide ? » vers WhatsApp : écrit help_requested (écran fermé) puis 303 vers le WhatsApp du support ; la destination est celle du serveur, jamais un paramètre
# ADR  : ADR-XXXX-evenements-d-usage-v2 (§4.2, §6) · UDR : 0061, 0128 · tous les rôles connectés ; écran inconnu : 422 sans rien écrire ; 20 demandes par minute et par compte
module Analytics
  class HelpRequestsController < AuthenticatedController
    include RecordsBehavior

    rate_limit to: 20, within: 1.minute, only: :create, by: -> { current_actor.user_id }, with: -> { head :too_many_requests }

    def create
      result = behavior.help_requested(actor: current_actor, screen: params[:screen].presence.then { it.is_a?(String) ? it : nil })
      return head(:unprocessable_content) if result.code == :invalid

      redirect_to support_destination, allow_other_host: true, status: :see_other
    end

    private

    # Le message prêt de la carte d'aide (UDR-0128) ; sans numéro WhatsApp configuré, la page d'aide.
    def support_destination
      helpers.support_contacts(user: shell_user).find { it.key == :whatsapp }&.href || help_path
    end
  end
end
