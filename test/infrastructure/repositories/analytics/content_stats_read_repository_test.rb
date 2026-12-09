require "test_helper"

# Pilotage produit, vague 2 Lot G : l'adaptateur du port gelé ContentStatsReadPort ne fait que passer la période à la query.
class Repositories::Analytics::ContentStatsReadRepositoryTest < ActiveSupport::TestCase
  FROM = Date.new(2026, 11, 7)
  TO = Date.new(2026, 12, 6)

  class FakeQuery
    attr_reader :calls

    def initialize = @calls = []

    def weak_exercises(**args) = record(:weak_exercises, args, { rows: [], total: 0 })

    def totals(**args) = record(:totals, args, { exercises_done_enough: 4, abandonment_rate: nil, lessons_without_practice: 2 })

    def coverage(**args) = record(:coverage, args, [])

    def labels = { levels: [], materials: [] }

    private

    def record(name, args, result)
      @calls << [ name, args ]
      result
    end
  end

  setup do
    @query = FakeQuery.new
    @repository = Repositories::Analytics::ContentStatsReadRepository.new(query: @query)
  end

  test "it implements the frozen port" do
    assert_includes Repositories::Analytics::ContentStatsReadRepository.ancestors, Ports::Analytics::ContentStatsReadPort
  end

  test "each read passes the period (and the limit) to the query" do
    assert_equal({ rows: [], total: 0 }, @repository.weak_exercises(from: FROM, to: TO, limit: 3))
    assert_equal 4, @repository.totals(from: FROM, to: TO)[:exercises_done_enough]
    assert_equal [], @repository.coverage(from: FROM, to: TO)
    assert_equal({ levels: [], materials: [] }, @repository.labels)
    assert_equal [ [ :weak_exercises, { from: FROM, to: TO, limit: 3 } ], [ :totals, { from: FROM, to: TO } ], [ :coverage, { from: FROM, to: TO } ] ],
                 @query.calls
  end

  test "the default query is the real one, empty on an empty catalog" do
    repository = Repositories::Analytics::ContentStatsReadRepository.new

    assert_equal({ rows: [], total: 0 }, repository.weak_exercises(from: FROM, to: TO, limit: 3))
  end
end
