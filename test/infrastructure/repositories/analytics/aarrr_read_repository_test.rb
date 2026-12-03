require "test_helper"

module Repositories
  module Analytics
    # Le relais du port de lecture AARRR : chaque méthode transmet ses filtres, tels quels, à la requête du Lot F.
    class AarrrReadRepositoryTest < ActiveSupport::TestCase
      class Recorder
        attr_reader :calls

        def initialize = @calls = []

        %i[tiles funnel funnel_by_class cohorts schools].each do |name|
          define_method(name) do |**arguments|
            @calls << [ name, arguments ]
            name
          end
        end
      end

      test "each reading is relayed to its query with named arguments and defaults" do
        aarrr = Recorder.new
        cohorts = Recorder.new
        schools = Recorder.new
        repository = AarrrReadRepository.new(aarrr:, cohorts:, schools:)
        day = Date.new(2026, 12, 2)

        assert_equal :tiles, repository.tiles(from: day, to: day)
        assert_equal :funnel, repository.funnel(from: day, to: day, school_id: 3)
        assert_equal :funnel_by_class, repository.funnel_by_class(step: :signups, from: day, to: day)
        assert_equal :cohorts, repository.cohorts(grain: :nth, step: 7, from: day, to: day)
        assert_equal :schools, repository.schools(from: day, to: day, page: 2)

        assert_equal [ :tiles, { from: day, to: day, population: :students, school_id: nil, classroom_id: nil } ], aarrr.calls[0]
        assert_equal [ :funnel, { from: day, to: day, school_id: 3, classroom_id: nil } ], aarrr.calls[1]
        assert_equal :signups, aarrr.calls[2].last[:step]
        assert_equal [ :nth, 7, :students ], cohorts.calls.first.last.values_at(:grain, :step, :population)
        assert_equal [ :active_7d, 2 ], schools.calls.first.last.values_at(:sort, :page)
      end
    end
  end
end
