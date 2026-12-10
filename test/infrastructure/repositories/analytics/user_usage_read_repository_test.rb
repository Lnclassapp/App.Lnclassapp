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
          test "find reads one person of any non-team role by public id" do
        school = create_school(name: "Lycée Alpha")
        student = create_student(classroom: create_classroom(school:, name: "3ème A"), contact: "0701020304")
        teacher = create_teacher(school:)
        repository = UserUsageReadRepository.new

        found = repository.find(public_id: student.public_id, today: TODAY)
        assert_equal [ student.id, "student", "0701020304", "Lycée Alpha", "3ème A" ], [ found.user_id, found.role, found.contact, found.school_name, found.classroom_name ]
        assert_equal "teacher", repository.find(public_id: teacher.public_id, today: TODAY).role
      end

      test "find is nil for unknown, anonymized, team and non-text ids" do
        anonymous = create_student(anonymized_at: Time.current)
        member = create_team_member(second_factor: false)
        repository = UserUsageReadRepository.new

        [ "nope", anonymous.public_id, member.public_id, nil, 12, [ "a" ], { a: 1 } ].each do |id|
          assert_nil repository.find(public_id: id, today: TODAY), id.inspect
        end
      end

      test "recent_events returns name and time only, newest first, limited, without the active day" do
        student = create_student
        base = Time.utc(2026, 12, 9, 12)
        35.times { |i| log_event("lesson_read", at: base + i.minutes, user_id: student.id, properties: { "course_id" => 4242 }) }
        log_active_day(student.id, on: Date.new(2026, 12, 9))
        log_event("lesson_read", at: base, user_id: create_student.id)
        events = UserUsageReadRepository.new.recent_events(user_id: student.id)

        assert_equal 30, events.size
        assert_equal [ :name, :occurred_at ], events.first.keys
        assert_equal base + 34.minutes, events.first[:occurred_at]
        assert_equal events.map { it[:occurred_at] }.sort.reverse, events.map { it[:occurred_at] }
        assert_equal [ "lesson_read" ], events.map { it[:name] }.uniq
        assert_equal 5, UserUsageReadRepository.new.recent_events(user_id: student.id, limit: 5).size
      end
    end
  end
end
