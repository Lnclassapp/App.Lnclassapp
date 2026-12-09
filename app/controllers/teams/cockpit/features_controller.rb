# 🌐 DELIVERY · Teams::Cockpit::FeaturesController
# Rôle : onglet « Fonctionnalités » du Cockpit (adoption, jours d'usage, rétention S+4, verdict, portes « Bientôt disponible ») ; lit le use case, ne calcule rien
# ADR  : XXXX (événements d'usage v2) §4.2 · UDR : XXXX (cockpit de l'équipe) § Fonctionnalités
module Teams
  module Cockpit
    class FeaturesController < BaseController
      # Une lecture en échec laisse l'en-tête, les onglets et le sélecteur : la phrase d'erreur prend la place du tableau (UDR §3, états).
      def show
        @population = population_param
        result = nil
        guarded { result = usage.call(actor: current_actor, segment: @population, week: @week) }
        return render_not_found if result&.failure?

        @usage = result&.value
        render status: @failed ? :internal_server_error : :ok
      end

      private

      def usage
        UseCases::Analytics::BuildFeatureUsage.new(usage: Repositories::Analytics::FeatureUsageReadRepository.new,
                                                   policy: Policies::Analytics::ReadCockpitPolicy.new)
      end

      # Un texte parmi les segments permis ; tout le reste (inconnu, tableau, hash) retombe sur les élèves.
      def population_param
        value = params[:population]
        return :students unless value.is_a?(String)

        Ports::Analytics::FeatureUsageReadPort::SEGMENTS.find { it.to_s == value } || :students
      end

      def guarded
        yield
      rescue ActiveRecord::ActiveRecordError => error
        Rails.error.report(error, handled: true, context: { screen: "cockpit_features" })
        @failed = true
      end
    end
  end
end
