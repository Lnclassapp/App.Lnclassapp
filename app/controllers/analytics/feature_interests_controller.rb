# 🌐 DELIVERY · Analytics::FeatureInterestsController
# Rôle : une porte « Bientôt disponible » touchée : écrit feature_interest (porte de Entities::Analytics::Door) puis ramène à l'accueil du rôle en disant « Bientôt disponible »
# ADR  : ADR-XXXX-evenements-d-usage-v2 (§4.2, §6) · UDR : accueil-eleve-grille-plus §3 · tous les rôles connectés ; porte inconnue : 422 sans rien écrire ; la destination est calculée par le serveur
module Analytics
  class FeatureInterestsController < AuthenticatedController
    include RecordsBehavior

    def create
      result = behavior.feature_interest(actor: current_actor, feature: params[:feature].presence.then { it.is_a?(String) ? it : nil })
      return head(:unprocessable_content) if result.code == :invalid

      redirect_to_home(status: :see_other, notice: t("shared.navigation.more.soon"))
    end
  end
end
