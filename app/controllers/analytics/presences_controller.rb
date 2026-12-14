# 🌐 DELIVERY · Analytics::PresencesController
# Rôle : reçoit le battement du temps passé : un POST sans corps lu, réponse 204 ; visiteur 401, équipe 204 sans écriture
# ADR  : XXXX (temps passé et suivi des entretiens) §4 · menace : aucun paramètre lu, jeton CSRF de la page, autre site 403, 3 appels par minute et par compte
module Analytics
  class PresencesController < ApplicationController
    allow_unauthenticated_access
    before_action :refuse_cross_site
    rate_limit to: 3, within: 1.minute, by: -> { current_actor&.user_id || request.remote_ip }, with: -> { head :too_many_requests }

    def create
      return head :unauthorized unless current_actor

      use_case.call(actor: current_actor)
      head :no_content
    end

    private

    def use_case
      UseCases::Analytics::RecordPresence.new(
        presences: Repositories::Analytics::PresenceRepository.new, policy: Policies::Analytics::RecordPresencePolicy.new, clock: Time
      )
    end

    def refuse_cross_site
      head :forbidden if request.headers["Sec-Fetch-Site"].to_s == "cross-site"
    end
  end
end
