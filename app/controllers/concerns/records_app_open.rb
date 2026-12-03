# 🌐 DELIVERY · RecordsAppOpen — date l'ouverture de l'app (« ?source=app » ou « ?source=android ») sur la page où elle arrive
# Rôle : toute page HTML d'une personne connectée, et plus seulement « / » : le programme d'arrière-plan ouvre directement l'accueil retenu (chantier demarrage-app)
# ADR  : 0082 (§4.3), 0084 (§4.6), 0086 (§4.6), hors-connexion (amendement demarrage-app), XXXX journal d'événements (app_opened)
module RecordsAppOpen
  extend ActiveSupport::Concern

  included do
    # Après les filtres de connexion d'Authentication : une page refusée (connexion, second facteur) ne date rien.
    before_action :record_app_open, if: -> { request.get? && request.format.html? && params[:source].present? && authenticated? }
  end

  private

  # ADR-0082 §4.3 : l'icône de l'app installée ouvre « ?source=app » (canal :pwa). ADR-0084 §4.6, ADR-0086 §4.6 : une
  # coque Android reconnue, élèves ou enseignants, ouvre « ?source=android » (canal :android), compté seulement s'il
  # vient d'elle ; tapé dans un navigateur, il ne date rien. Toute autre source est ignorée.
  def app_open_channel
    case params[:source]
    when "app" then :pwa
    when "android" then :android if lnclass_app?
    end
  end

  # Le résultat n'est pas lu : un refus de la policy (direction, équipe, second facteur non vérifié) est muet, et une
  # panne de la base ne bloque jamais la page : elle est journalisée (config/initializers/error_reporting.rb). Toute
  # autre erreur est un bogue : elle remonte.
  def record_app_open
    channel = app_open_channel
    return unless channel

    UseCases::Identity::RecordAppOpen.new(
      users: Repositories::Identity::UserRepository.new, policy: Policies::Identity::RecordAppOpenPolicy.new,
      clock: Time.zone, reporter: Rails.error, recoverable: ActiveRecord::ActiveRecordError,
      event_log: Repositories::Analytics::EventLogRepository.new
    ).call(actor: current_actor, channel:)
  end
end
