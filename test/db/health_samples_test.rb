require "test_helper"

# ADR-0155 §4.1, §7 : ce que la base impose à la table des mesures de santé, et ce qu'elle ne peut pas porter.
class HealthSamplesTest < ActiveSupport::TestCase
  PERSONAL = /user|student|teacher|school|ip|path|url|param|agent|message|email|name|phone/

  def connection = ActiveRecord::Base.connection

  def insert(hour: Time.utc(2026, 12, 9, 10), kind: "request", key: "catalog/courses#show", **extra)
    Orm::HealthSample.create!(hour:, kind:, key:, count: 1, **extra)
  end

  test "the table holds the columns of the ADR and no column that could carry a person, a URL or a message" do
    columns = connection.columns("health_samples").map(&:name)

    assert_equal %w[count duration_ms_max duration_ms_sum failures gt_10000 hour id key kind le_100 le_1000 le_10000 le_1500 le_200 le_2000 le_300 le_3000 le_500 le_750], columns.sort
    assert_empty columns.grep(PERSONAL)
  end

  test "the types and defaults follow §4.1" do
    columns = connection.columns("health_samples").index_by(&:name)

    assert_equal [ :datetime, false ], [ columns["hour"].type, columns["hour"].null ]
    assert_equal [ :string, 8, false ], [ columns["kind"].type, columns["kind"].limit, columns["kind"].null ]
    assert_equal [ :string, 120, false ], [ columns["key"].type, columns["key"].limit, columns["key"].null ]
    assert_equal 8, columns["duration_ms_sum"].limit # bigint
    %w[count failures le_100 le_200 le_300 le_500 le_750 le_1000 le_1500 le_2000 le_3000 le_10000 gt_10000].each do |name|
      assert_equal [ :integer, false ], [ columns[name].type, columns[name].null ], name
    end
    sample = insert

    assert_equal [ 0, 0, 0, 0 ], [ sample.reload.failures, sample.duration_ms_sum, sample.le_100, sample.gt_10000 ]
  end

  test "a measure is unique by hour, kind and key; the same key may exist in another hour or kind" do
    insert
    insert(hour: Time.utc(2026, 12, 9, 11))
    insert(kind: "job")

    assert_raises(ActiveRecord::RecordNotUnique) { insert }
  end

  test "the kind is one of request, job, error" do
    %w[request job error].each { |kind| assert insert(kind:, key: "k-#{kind}").persisted? }

    assert_raises(ActiveRecord::StatementInvalid) { insert(kind: "user") }
  end

  test "a key is never a URL: a question mark or an equal sign is refused by the database" do
    assert insert(key: "ActiveRecord::Deadlocked@application.action_dispatch", kind: "error").persisted?

    assert_raises(ActiveRecord::StatementInvalid) { insert(key: "catalog/courses#show?q=secret") }
    assert_raises(ActiveRecord::StatementInvalid) { insert(key: "q=1") }
  end

  test "the CHECK constraints are validated (the second migration ran)" do
    unvalidated = connection.select_values("SELECT conname FROM pg_constraint WHERE conrelid = 'health_samples'::regclass AND contype = 'c' AND NOT convalidated")

    assert_empty unvalidated
    assert_equal 2, connection.select_value("SELECT COUNT(*) FROM pg_constraint WHERE conrelid = 'health_samples'::regclass AND contype = 'c'")
  end

  test "the read index is on kind then hour" do
    assert(connection.indexes("health_samples").any? { it.columns == %w[kind hour] && !it.unique })
  end
end
