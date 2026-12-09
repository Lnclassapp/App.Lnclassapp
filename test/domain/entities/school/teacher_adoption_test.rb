require "test_helper"

# UDR accueil direction §3.2 : « N sur M ont donné un devoir » et un geste par enseignant à relancer : d'abord ceux qui
# n'ont rien donné depuis 7 jours ou plus (au moins une classe), puis ceux qui n'ont déclaré aucune classe ; le plus ancien
# d'abord dans chaque groupe. L'écart se dit en semaines, puis en mois, jamais en jours.
module Entities
  module School
    class TeacherAdoptionTest < ActiveSupport::TestCase
      TODAY = Date.new(2026, 12, 9)
      WINDOW = AdoptionWindow.ending(TODAY)

      def teacher(name, classrooms: 2, last: nil, joined: Date.new(2026, 9, 1))
        TeacherAdoption::Teacher.new(public_id: "t-#{name}", first_name: name, name: "#{name} Test", material: "Maths",
                                     classrooms_count: classrooms, last_assignment_on: last, joined_on: joined)
      end

      def adoption(*teachers) = TeacherAdoption.call(teachers:, window: WINDOW)

      test "a teacher who gave an assignment in the window is adopted, on the first day and on the last" do
        result = adoption(teacher("Awa", last: Date.new(2026, 12, 3)), teacher("Bintou", last: TODAY))

        assert_equal [ 2, 2, [] ], [ result.adopted, result.total, result.nudges ]
      end

      test "an assignment the day before the window is not adoption: the teacher is idle for 7 days" do
        result = adoption(teacher("Awa", last: Date.new(2026, 12, 2)))

        assert_equal [ 0, 1 ], [ result.adopted, result.total ]
        assert_equal [ :inactive, Date.new(2026, 12, 2) ], [ result.nudges.sole.kind, result.nudges.sole.teacher.last_assignment_on ]
        assert_equal TeacherAdoption::Gap.new(unit: :weeks, count: 1), result.nudges.sole.gap
      end

      test "a school without teacher counts 0 on 0 and has no nudge" do
        result = adoption

        assert_equal [ 0, 0, [] ], [ result.adopted, result.total, result.nudges ]
      end

      test "idle teachers come before teachers without classroom, the oldest first in each group, never first" do
        result = adoption(teacher("Zita", classrooms: 0, joined: Date.new(2026, 10, 1)),
                          teacher("Yao", last: Date.new(2026, 11, 20)),
                          teacher("Xavier", classrooms: 0, joined: Date.new(2026, 9, 5)),
                          teacher("Wilfried", last: nil),
                          teacher("Vanessa", last: Date.new(2026, 11, 1)))

        assert_equal [ [ :inactive, "Wilfried" ], [ :inactive, "Vanessa" ], [ :inactive, "Yao" ],
                       [ :without_classroom, "Xavier" ], [ :without_classroom, "Zita" ] ],
                     result.nudges.map { [ it.kind, it.teacher.first_name ] }
      end

      test "two nudges of the same age are ordered by name" do
        result = adoption(teacher("Zoé", last: Date.new(2026, 11, 1)), teacher("Abel", last: Date.new(2026, 11, 1)))

        assert_equal %w[Abel Zoé], result.nudges.map { it.teacher.first_name }
      end

      test "a teacher without classroom who never gave an assignment is a « without classroom » nudge with no gap" do
        nudge = adoption(teacher("Awa", classrooms: 0)).nudges.sole

        assert_equal [ :without_classroom, nil ], [ nudge.kind, nudge.gap ]
      end

      test "an adopted teacher without a current classroom is not nudged" do
        result = adoption(teacher("Awa", classrooms: 0, last: TODAY))

        assert_equal [ 1, [] ], [ result.adopted, result.nudges ]
      end

      test "a teacher with a classroom who never gave an assignment has a « never » gap" do
        assert_equal TeacherAdoption::Gap.new(unit: :never, count: nil), adoption(teacher("Awa")).nudges.sole.gap
      end

      test "the gap is said in weeks from 7 days, in months from 60 days, never in days" do
        { 7 => [ :weeks, 1 ], 13 => [ :weeks, 1 ], 14 => [ :weeks, 2 ], 21 => [ :weeks, 3 ], 59 => [ :weeks, 8 ],
          60 => [ :months, 2 ], 95 => [ :months, 3 ], 400 => [ :months, 13 ] }.each do |days, (unit, count)|
          gap = adoption(teacher("Awa", last: TODAY - days)).nudges.sole.gap

          assert_equal TeacherAdoption::Gap.new(unit:, count:), gap, "#{days} days"
        end
      end
    end
  end
end
