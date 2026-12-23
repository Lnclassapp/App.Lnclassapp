# ADR-0034: one seed file per context, each loaded only in its environments. Production Rails (Develop and production) runs identity (the
# bootstrap invitation of the first team member) and contenus: that task loads the lessons on Develop and does nothing in production.
# The referential, the DRENA and the schools are created there by the team on screen or by import. No data set is seeded on Develop any more
# (chantier jeux-de-donnees-retires, 2026-12-23): the fictitious accounts of development.rb are for the local machine only.
SEEDS = { "identity" => :all, "contenus" => %w[production], "catalog" => %w[development test], "school" => %w[development test],
          "development" => %w[development] }.freeze

# Once, on Develop only: the whole database is emptied, team accounts and lessons included (owner's decision, 2026-12-23). First, so that
# identity then prints the bootstrap invitation. To remove with its file once Develop is empty.
if Rails.env.production? && ENV["RAILWAY_ENVIRONMENT_NAME"].to_s.strip.casecmp?("develop") && !PrEnvironment.active?
  load Rails.root.join("db/seeds/vider_develop.rb")
end

SEEDS.each { |name, stages| load Rails.root.join("db/seeds/#{name}.rb") if stages == :all || stages.include?(Rails.env) }
