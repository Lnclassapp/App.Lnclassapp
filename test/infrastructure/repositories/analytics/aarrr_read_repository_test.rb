require "test_helper"

module Repositories
  module Analytics
    # Le relais du port de lecture de l'entonnoir : la méthode transmet ses filtres, tels quels, à la requête.
    class AarrrReadRepositoryTest < ActiveSupport::TestCase
      class Recorder
        attr_reader :calls

        def initialize = @calls = []

        def funnel(**arguments)
          @calls << [ :funnel, arguments ]
          :funnel
        end
      end

      test "the funnel is relayed to its query with named arguments and defaults" do
        aarrr = Recorder.new
        repository = AarrrReadRepository.new(aarrr:)
        day = Date.new(2026, 12, 2)

        assert_equal :funnel, repository.funnel(from: day, to: day)
        assert_equal :funnel, repository.funnel(from: day, to: day, school_id: 3)

        assert_equal [ :funnel, { from: day, to: day, school_id: nil, classroom_id: nil } ], aarrr.calls[0]
        assert_equal [ :funnel, { from: day, to: day, school_id: 3, classroom_id: nil } ], aarrr.calls[1]
      end

      test "the port has no other reading: the tiles, cohorts and schools of the old AARRR screen are gone" do
        assert_equal [ :funnel ], Ports::Analytics::AarrrReadPort.instance_methods(false)
        assert_equal [ :funnel ], AarrrReadRepository.instance_methods(false)
      end
    end
  end
end
