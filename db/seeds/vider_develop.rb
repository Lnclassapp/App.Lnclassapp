# Vide toute la base de Develop, une seule fois (chantier jeux-de-donnees-retires ; décision du porteur, 2026-12-23) : comptes, équipe et vrais
# testeurs compris, établissements, classes, activité, leçons et référentiel.
# Joué par db/seeds.rb sur Develop seulement, avant l'invitation d'amorçage (db/seeds/identity.rb), seul accès à une base vide : sans
# TEAM_BOOTSTRAP_CONTACT bien écrite, rien n'est vidé. Le référentiel et les leçons se rechargent au déploiement qui suit la création du compte équipe.
# db:seed rejoue à chaque déploiement : la marque écrite dans ar_internal_metadata, dans la même transaction, empêche un second passage
# d'effacer ce qui a été créé depuis. Fichier à supprimer une fois Develop vidée.
# L'échec annule tout ; il est journalisé, jamais levé : il ne bloque pas le déploiement.
unless Rails.env.test? || (Rails.env.production? && ENV["RAILWAY_ENVIRONMENT_NAME"].to_s.strip.casecmp?("develop") && !PrEnvironment.active?)
  raise "db/seeds/vider_develop.rb est réservé à Develop et au test"
end

marker = "develop_videe"
# Gardées : le schéma et ses marques, la file de tâches en service, et la liste des fichiers envoyés, que la purge quotidienne des fichiers
# orphelins (Shared::PurgeUnattachedBlobsJob) efface avec les fichiers eux-mêmes.
kept = %w[schema_migrations ar_internal_metadata active_storage_blobs active_storage_variant_records]

begin
  Orm::User.transaction do
    connection = Orm::User.connection
    metadata = Orm::User.connection_pool.internal_metadata
    # Deux semis au même moment : le second attend, puis lit la marque du premier.
    connection.execute("SELECT pg_advisory_xact_lock(hashtext('#{marker}'))")
    if metadata[marker]
      puts "[vider] Develop déjà vidée le #{metadata[marker]}"
    elsif !Entities::Identity::Contact::FORMAT.match?(ENV["TEAM_BOOTSTRAP_CONTACT"].to_s)
      puts "[vider] Develop non vidée : TEAM_BOOTSTRAP_CONTACT est absente ou mal écrite (dix chiffres, sans espace ni indicatif), plus personne ne pourrait entrer. Rien n'a changé."
    else
      # L'application sert pendant le semis : au-delà d'une demi-minute d'attente d'un verrou, on renonce jusqu'au prochain déploiement.
      connection.execute("SET LOCAL lock_timeout = '30s'")
      users = Orm::User.count
      emptied = connection.tables.reject { kept.include?(it) || it.start_with?("solid_queue_", "solid_cable_") }
      connection.execute("TRUNCATE #{emptied.map { connection.quote_table_name(it) }.join(', ')}")
      metadata[marker] = Date.current.iso8601
      puts "[vider] Develop vidée : #{emptied.size} tables, #{users} comptes effacés"
    end
  end
rescue StandardError => error
  Rails.logger.error("[vider] Develop non vidée, rien n'a changé : #{error.class} : #{error.message}")
  puts "[vider] Develop non vidée, rien n'a changé : #{error.class} : #{error.message.lines.first(2).join(' ').squish}"
end
