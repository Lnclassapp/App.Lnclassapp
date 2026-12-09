# 🌐 DELIVERY · Analytics::BrowserEventsController
# Rôle : reçoit les faits que seul le navigateur connaît (pwa_installed, push_opened, copie ou QR d'un lien) : un POST JSON, nom, clé d'envoi ou genre seulement, réponse 204
# ADR  : XXXX journal d'événements (§4.3), ADR-XXXX-evenements-d-usage-v2 · menace : nom fermé (422 sinon), envoi vérifié côté serveur, aucun corps libre, limite de débit
module Analytics
  class BrowserEventsController < ApplicationController
    allow_unauthenticated_access
    # Le programme d'arrière-plan (clic de notification) n'a pas le jeton de la page : on refuse à la place tout appel d'un autre site
    # (en-tête Sec-Fetch-Site posé par le navigateur) ; le cookie de session est SameSite, et l'écriture se limite à deux faits sans risque.
    skip_forgery_protection
    before_action :refuse_cross_site
    rate_limit to: 30, within: 1.minute, by: -> { current_actor&.user_id || request.remote_ip }, with: -> { head :too_many_requests }

    PLATFORMS = { /Android/i => "android", /iPhone|iPad|iPod/i => "ios" }.freeze

    def create
      result = use_case.call(actor: current_actor, name: params[:name].to_s, delivery: delivery_param, platform:,
                               visitor_id: readable_origin&.fetch("v"), kind: string_param(:kind), channel: string_param(:channel))
      head(result.success? ? :no_content : :unprocessable_entity)
    end

    private

    def use_case
      UseCases::Analytics::RecordBrowserEvent.new(
        event_log: Repositories::Analytics::EventLogRepository.new, deliveries: Repositories::Communication::PushDeliveryRepository.new, clock: Time.zone
      )
    end

    # Une chaîne seulement : un tableau ou un objet forgé n'est pas une clé d'envoi.
    def delivery_param = string_param(:delivery)

    def string_param(key) = params[key].presence.then { it.is_a?(String) ? it : nil }

    # Classe grossière (jamais l'agent utilisateur lui-même, qui n'est pas écrit).
    def platform = PLATFORMS.find { |pattern, _| request.user_agent.to_s.match?(pattern) }&.last || "other"

    def refuse_cross_site
      head :forbidden if request.headers["Sec-Fetch-Site"].to_s == "cross-site"
    end
  end
end
