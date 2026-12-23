# ADR-0034, amended by ADR-0108: one seed file per context, each loaded only in its environments. Production runs
# identity alone (the bootstrap invitation of the first team member); the referential, the DRENA and the schools are
# created by the team on screen or by import. In development the standard test set (db/seeds/standard.rb: three schools, their
# accounts and the lessons of the manifest, published; chantier standard-de-test) and its quarter of simulated activity
# (db/seeds/standard/activite.rb) are loaded by bin/jeu-standard. The former demo files stay available through
# bin/tester-pr --tout-contenu. Production Rails also runs
# contenus (Develop and production share it): the task loads the lessons on Develop, and only creates missing ones on Staging.
# Develop (Lot I of standard-de-test, ADR §4 point 5) receives the schools, classrooms and accounts of the standard set and their
# activity, nothing deleted or changed; its lessons stay with contenus:charger. A failure of the set there is printed and logged, never raised.
load_stage = Entities::Catalog::AutomaticLoadStage.for(name: ENV["RAILWAY_ENVIRONMENT_NAME"], pr_environment: PrEnvironment.active?)
develop = load_stage.whole_lessons?
stage = Rails.env.production? && develop ? "develop" : Rails.env
SEEDS = { "identity" => :all, "contenus" => %w[production develop], "catalog" => %w[development test], "school" => %w[development test],
          "development" => %w[development], "standard" => %w[develop], "standard/abonnements" => %w[develop],
          "standard/activite" => %w[develop] }.freeze

SEEDS.each do |name, stages|
  next unless stages == :all || stages.include?(stage)

  load Rails.root.join("db/seeds/#{name}.rb")
rescue StandardError => error
  # Les abonnements du jeu ne sont pas facultatifs : sans eux les élèves du jeu sont bloqués au 8e jour. Leur erreur remonte.
  raise unless stage == "develop" && name.start_with?("standard") && name != "standard/abonnements"

  Rails.logger.error("[#{name}] semis impossible sur Develop : #{error.class} : #{error.message}\n#{error.backtrace&.first(5)&.join("\n")}")
  puts "[#{name}] semis impossible sur Develop : #{error.class} : #{error.message}"
end
