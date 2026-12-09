# Mesure de santé technique (ADR-0155, pilotage produit, vague 4, Lot L1) : trois abonnés cumulent en mémoire, sans une requête SQL
# dans celle de l'élève, les requêtes par route nommée, les jobs par classe et les erreurs par classe ; Health::Collector les écrit
# toutes les 60 s (un fil par processus, démarré à la première mesure, donc après le fork de Puma). Éteinte en test (le test de
# l'abonné l'allume) et dans les environnements de PR. À ne pas faire : lire payload[:path], payload[:params], request.fullpath ou
# error.message ; écrire dans la base depuis un abonné ; ajouter une gemme de mesure.
health = Rails.application.config.x.health
health.enabled = !Rails.env.test? && !PrEnvironment.active?
health.flush_every = Rails.env.test? ? nil : 60

# Les abonnés ne sont posés qu'une fois : deux abonnements compteraient chaque requête deux fois.
health.subscribed ||= begin
  # Un abonné qui lève remonterait dans la requête de l'élève ou dans le job : tout est rattrapé et signalé, jamais perdu en silence.
  # Le statut est celui que Rails range dans le payload, y compris pour une exception (RecordNotFound : 404, pas une panne).
  ActiveSupport::Notifications.subscribe("process_action.action_controller") do |event|
    payload = event.payload
    key = "#{payload[:controller].to_s.underscore.delete_suffix('_controller')}##{payload[:action]}"
    Health::Collector.instance.record_request(key:, ms: event.duration.round, failed: payload[:status].to_i >= 500)
  rescue StandardError => error
    Rails.error.report(error, handled: true, severity: :error, source: "health.subscriber")
  end

  ActiveSupport::Notifications.subscribe("perform.active_job") do |event|
    Health::Collector.instance.record_job(key: event.payload[:job].class.name, ms: event.duration.round,
                                          failed: event.payload[:exception_object].present?)
  rescue StandardError => error
    Rails.error.report(error, handled: true, severity: :error, source: "health.subscriber")
  end

  # Un objet simple plutôt que Health::ErrorCounter : la classe se recharge en développement, l'abonné de Rails.error resterait périmé.
  error_counter = Object.new
  # Ce qu'il ne peut pas compter, il le journalise (sans message) : le signaler à Rails.error le rappellerait.
  error_counter.define_singleton_method(:report) do |error, **details|
    Health::ErrorCounter.new.report(error, **details)
  rescue StandardError => failure
    Rails.logger.error("[Health] error counter failed: #{failure.class}")
  end
  Rails.error.subscribe(error_counter)
  true
end
