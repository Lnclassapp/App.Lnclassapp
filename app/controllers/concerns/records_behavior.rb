# 🌐 DELIVERY · RecordsBehavior — écrit un fait de comportement (aide, intérêt, écran vide, corrigé, copie hors ligne, salle) depuis un contrôleur, une fois l'accès autorisé
# Rôle : monte le use case Analytics::RecordBehavior ; le résultat n'est lu que par les routes « enregistrer puis rediriger » (valeur refusée : 422)
# ADR  : ADR-XXXX-evenements-d-usage-v2 (§4.2, §4.3 : jamais avant l'autorisation ; §6 : la destination est calculée par le serveur) · aucun script de mesure (grep app/javascript)
module RecordsBehavior
  extend ActiveSupport::Concern

  private

  def behavior
    UseCases::Analytics::RecordBehavior.new(event_log: Repositories::Analytics::EventLogRepository.new,
                                            policy: Policies::Analytics::RecordBehaviorPolicy.new, clock: Time.zone)
  end
end
