require "test_helper"

# ADR-XXXX (journal d'événements) §7 : la contrainte CHECK de la table et la liste du domaine ne divergent pas.
class AnalyticsEventsGuardTest < ActiveSupport::TestCase
  def check_names
    definition = ActiveRecord::Base.connection.select_value(<<~SQL)
      SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'analytics_events_name_values'
    SQL
    definition.scan(/'([a-z_]+)'/).flatten
  end

  test "the CHECK of analytics_events and Event::NAMES hold the same list" do
    assert_equal Entities::Analytics::Event::NAMES.sort, check_names.sort
  end

  test "the unique key is partial and the daily counts key treats NULL as equal" do
    indexes = ActiveRecord::Base.connection.indexes("analytics_events")
    unique = indexes.find { it.unique }
    assert_equal [ %w[name dedup_key], "(dedup_key IS NOT NULL)" ], [ unique.columns, unique.where ]
    assert(indexes.any? { it.using == :brin && it.columns == [ "occurred_at" ] })

    daily = ActiveRecord::Base.connection.indexes("analytics_daily_counts").find(&:unique)
    assert daily.nulls_not_distinct
  end
end
