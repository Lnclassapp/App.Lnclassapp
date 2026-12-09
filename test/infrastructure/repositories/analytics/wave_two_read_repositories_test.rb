require "test_helper"

# Socle de la vague 2 : les trois adaptateurs répondent « pas de donnée » dans la forme gelée par les ports, jusqu'aux lots qui les remplissent.
class WaveTwoReadRepositoriesTest < ActiveSupport::TestCase
  FROM = Date.new(2026, 11, 1)
  TO = Date.new(2026, 11, 30)

  test "feature usage answers every feature and door with no data" do
    repository = Repositories::Analytics::FeatureUsageReadRepository.new
    adoption = repository.adoption(segment: :students, from: FROM, to: TO)

    assert_equal Entities::Analytics::Feature::ALL, adoption.keys
    assert_equal({ users: 0, base: 0, active_days: nil }, adoption.values.first)
    assert_equal Entities::Analytics::Feature::ALL.index_with { nil }, repository.retention_s4(segment: :teachers, week: Entities::Analytics::SchoolWeek.new(monday: Date.new(2026, 11, 30)))
    assert_equal Entities::Analytics::Door::ALL.index_with { 0 }, repository.interest(from: FROM, to: TO)
  end

  test "content stats answers with nothing to correct" do
    repository = Repositories::Analytics::ContentStatsReadRepository.new

    assert_equal({ rows: [], total: 0 }, repository.weak_exercises(from: FROM, to: TO, limit: 5))
    assert_equal({ exercises_done_enough: 0, abandonment_rate: nil, lessons_without_practice: 0 }, repository.totals(from: FROM, to: TO))
    assert_empty repository.coverage(from: FROM, to: TO)
  end

  test "team inbox answers with nothing to process" do
    repository = Repositories::Analytics::TeamInboxReadRepository.new

    assert_empty repository.pending_items(limit: 5)
    assert_equal 0, repository.signups_on(date: FROM)
    assert_nil repository.learners_between(from: FROM, to: TO)
    assert_equal 0, repository.at_risk_schools_count(week: nil)
  end
end
