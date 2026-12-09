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

# Pilotage produit, Lot 0 : l'agrégat hebdomadaire des actifs (ADR événements d'usage v2 §4.3.5) pour tout l'historique du journal.
# `bin/rails analytics:rollup_weekly[2026-09-01]` : de la semaine de cette date (défaut : le premier événement) à la semaine courante.
namespace :analytics do
  desc "Recalcule analytics_weekly_actives depuis le journal (rejouable ; argument facultatif : date de départ)"
  task :rollup_weekly, [ :from ] => :environment do |_task, args|
    rollup = Queries::Analytics::RollupWeeklyActives.new
    from = args[:from].present? ? Date.iso8601(args[:from]) : Orm::AnalyticsEvent.minimum(:occurred_on)
    if from.nil?
      puts "Journal vide : aucune semaine à agréger."
      next
    end

    weeks = rollup.weeks_between(from:, through: Date.current)
    weeks.each_slice(26) { |slice| rollup.call(weeks: slice) }
    puts "#{weeks.size} semaine(s) agrégées, du #{weeks.first.to_param} au #{weeks.last.to_param}."
  end
end

# Pilotage produit, Lot 0 : rejoue le cumul quotidien de tout l'historique du journal (le job nocturne ne rattrape que depuis le dernier jour agrégé).
namespace :analytics do
  desc "Rejoue analytics_daily_counts depuis le journal, du premier événement (ou de la date donnée) jusqu'à hier"
  task :rollup_daily, [ :from ] => :environment do |_task, args|
    from = args[:from].present? ? Date.iso8601(args[:from]) : Orm::AnalyticsEvent.minimum(:occurred_on)
    through = Date.current - 1
    if from.nil? || from > through
      puts "Rien à agréger."
      next
    end

    rollup = Queries::Analytics::RollupDailyCounts.new
    (from..through).each { |day| rollup.call(day:) }
    puts "#{(from..through).count} jour(s) agrégés, du #{from} au #{through}."
  end
end
