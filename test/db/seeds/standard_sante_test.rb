require "test_helper"

# Pilotage produit, vague 4 Lot L2 (ADR-0155) : le jeu standard porte huit jours de mesures de santé fictives (db/seeds/standard/pilotage.rb), pour que
# l'écran « Support et santé » ait des chiffres ; rejouable, une heure déjà mesurée n'est jamais remplacée ni additionnée. Jamais en production (le script refuse).
class StandardSanteTest < ActiveSupport::TestCase
  SEEDS = Rails.root.join("db/seeds")
  KEYS = %w[STANDARD_LESSONS_LIMIT STANDARD_ACTIVITY_SIZE STANDARD_QUIET].freeze
  NOW = Time.zone.local(2026, 12, 9, 10)
  COLUMNS = %i[hour kind key count failures le_100 gt_10000].freeze

  setup do
    %w[catalog school].each { load SEEDS.join("#{it}.rb").to_s, true }
    @previous = ENV.values_at(*KEYS)
    ENV.update("STANDARD_LESSONS_LIMIT" => "3", "STANDARD_ACTIVITY_SIZE" => "reduite", "STANDARD_QUIET" => "1")
    capture_io { load SEEDS.join("standard.rb").to_s, true }
  end

  teardown { KEYS.zip(@previous) { |key, value| ENV[key] = value } }

  def play = travel_to(NOW) { capture_io { load SEEDS.join("standard/pilotage.rb").to_s, true } }
  def samples = Orm::HealthSample.pluck(*COLUMNS).sort_by(&:to_s)

  test "eight days of fictitious samples are written hour by hour, none in the current hour, consistent with the table, and a replay changes nothing" do
    play
    first = samples
    play

    assert_equal first, samples
    assert_equal [ Time.utc(2026, 12, 1, 10), Time.utc(2026, 12, 9, 9) ], Orm::HealthSample.pick(Arel.sql("MIN(hour), MAX(hour)"))
    assert_equal %w[job request], Orm::HealthSample.distinct.pluck(:kind).sort
    assert_equal 8, Orm::HealthSample.where(kind: "job", key: "Analytics::RollupDailyCountsJob").count
    assert_empty Orm::HealthSample.where("key ~ '[?=]' OR count <> (le_100 + le_200 + le_300 + le_500 + le_750 + le_1000 + le_1500 + le_2000 + le_3000 + le_10000 + gt_10000)")
  end

  test "a measured hour is neither replaced nor added to, so the real collection of Develop is kept" do
    Orm::HealthSample.create!(hour: Time.utc(2026, 12, 9, 9), kind: "request", key: "catalog/courses#show", count: 5, le_100: 5)
    play

    assert_equal [ 5, 5 ], Orm::HealthSample.find_by!(hour: Time.utc(2026, 12, 9, 9), kind: "request", key: "catalog/courses#show").values_at(:count, :le_100)
  end

  test "the screen has figures on the set: screens above and under 1.5 s, a small share of server errors, a busy home screen among the slowest" do
    play
    query = Queries::Health::Overview.new(cache: ActiveSupport::Cache::NullStore.new)
    use_case = UseCases::Health::ReadOverview.new(overview: Repositories::Health::OverviewReadRepository.new(query:), policy: Policies::Analytics::ReadCockpitPolicy.new)

    overview = use_case.call(actor: Entities::Identity::Actor.new(user_id: 1, role: :team, team_role: "admin"), now: NOW).value

    assert_predicate overview, :measured?
    assert_includes overview.slowest.map(&:key), "classroom/student_homes#show"
    assert_operator overview.counted_screens.count { !it.within_budget? }, :>=, 2
    assert_operator overview.counted_screens.count(&:within_budget?), :>=, 2
    assert_not_includes overview.counted_screens.map(&:key), "identity/sessions#create", "a submission is not a screen"
    assert_operator overview.server_error_percent, :>, 0
    assert_operator overview.server_error_percent, :<, 1
  end
end
