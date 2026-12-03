# Reprise de l'historique dans le journal d'événements : `bin/rails analytics:backfill` (chantier dashboard-aarrr, Lot H).
# Rejouable : un fait déjà journalisé n'est jamais doublé. Lots de 5 000 lignes, hors heures de classe (lecture des tables métier).
# Reprise après interruption : AFTER="users=1200,essential_reads=5000" ; sources choisies : ONLY=users,cards. Comptes seulement à l'écran.
namespace :analytics do
  desc "Reprend l'historique (inscriptions, lectures, séances, devoirs, cartes…) dans analytics_events, puis agrège les jours repris"
  task backfill: :environment do
    backfill = Queries::Analytics::BackfillEvents.new
    only = ENV["ONLY"]&.split(",")&.map(&:strip)
    unknown = Array(only) - backfill.source_keys
    abort "Sources inconnues : #{unknown.join(', ')} (connues : #{backfill.source_keys.join(', ')})" if unknown.any?

    after = ENV.fetch("AFTER", "").split(",").to_h { it.split("=", 2).then { |key, id| [ key.strip, id.to_i ] } }
    started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    result = backfill.call(only:, after:, rollup: true,
                           on_batch: ->(key, last_id, written) { puts "#{key}: jusqu'à l'id #{last_id} (#{written} écrits)" })
    seconds = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - started).round(1)
    puts "Reprise terminée en #{seconds} s : #{result[:rows]} lignes lues, #{result[:written]} événements écrits, " \
         "#{result[:days].size} jour(s) agrégés. Dernier id par source : #{result[:last_ids].map { |k, v| "#{k}=#{v}" }.join(',')}"
  end
end
