require "test_helper"

module Repositories
  module Analytics
    # L'adaptateur du port gelé UserUsageReadPort : il répond dans la forme du port (la fiche et les actions viennent avec le Lot C).
    class UserUsageReadRepositoryTest < ActiveSupport::TestCase
      TODAY = Date.new(2026, 12, 10)

      test "it implements the frozen port and answers what the query reads" do
        school = create_school(name: "Lycée Alpha")
        student = create_student(classroom: create_classroom(school:, name: "3ème A"))
        repository = UserUsageReadRepository.new
        filters = { school: nil, classroom: nil, segment: nil, app: nil }

        assert_includes UserUsageReadRepository.ancestors, Ports::Analytics::UserUsageReadPort
        assert_equal [ student.id ], repository.page(role: :students, filters:, page: 1, today: TODAY)[:rows].map(&:user_id)
        assert_equal({ heavy: [], new: [ student.id ], dropped: [] }, repository.call_candidates(role: :students, today: Date.current).transform_values { |rows| rows.map(&:user_id) })
        assert_equal [ "Lycée Alpha" ], repository.schools(role: :students).map { it[:name] }
        assert_equal [ "3ème A" ], repository.classrooms(school_public_id: school.public_id).map { it[:name] }
        assert_nil repository.measured_since
      end
    end
  end
end
