require "test_helper"

# Pilotage produit, Lot I : le repository lit les faits puis laisse le domaine trancher ; il n'ajoute aucune règle.
class Repositories::Classroom::TeacherGuidanceReadRepositoryTest < ActiveSupport::TestCase
  TODAY = Date.new(2026, 12, 9)

  setup do
    @school = create_school
    @svt = create_material(name: "SVT", category: "science")
    @classroom = create_classroom(school: @school, name: "Tle D 1", school_year: "2026-2027")
    @teacher = create_teacher(school: @school, material: @svt, classrooms: [ @classroom ])
    create_student(classroom: @classroom)
  end

  def repository = Repositories::Classroom::TeacherGuidanceReadRepository.new

  test "today: the domain's gestures, from the facts read for the teacher" do
    create_assignment(classroom: @classroom, assignable: create_exercise(essential: create_essential(course: create_course(material: @svt))),
                      by: @teacher, due_on: TODAY - 1, assigned_at: (TODAY - 3).in_time_zone)

    gesture = repository.today(teacher_id: @teacher.id, school_id: @school.id, today: TODAY).sole

    assert_equal [ :chase, "Tle D 1", 1 ], [ gesture.kind, gesture.classroom_name, gesture.count ]
  end

  test "today: no gesture for a teacher with nothing to do" do
    assert_empty repository.today(teacher_id: @teacher.id, school_id: @school.id, today: TODAY)
  end

  test "getting started: the facts of the four steps" do
    facts = repository.getting_started(teacher_id: @teacher.id, school_id: @school.id, today: TODAY)

    assert_equal [ 1, 1, false ], [ facts.classrooms, facts.students, facts.first_assignment ]
  end
end
