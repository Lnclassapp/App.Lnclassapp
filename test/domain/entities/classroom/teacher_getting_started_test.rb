require "test_helper"

# Pilotage produit, Lot I (UDR « accueil enseignant ») §3.3 : la liste de démarrage en quatre étapes, disparue au premier devoir donné.
class Entities::Classroom::TeacherGettingStartedTest < ActiveSupport::TestCase
  Start = Entities::Classroom::TeacherGettingStarted

  def facts(classrooms: 1, shared: false, students: 0, assigned: false, active_class: false, first_classroom: "c1")
    Start::Facts.new(classrooms:, link_shared: shared, students:, first_assignment: assigned, active_class:, first_classroom_public_id: first_classroom)
  end

  test "four steps, in order, with the done ones" do
    steps = Start.steps(facts(classrooms: 2, shared: true, students: 2))

    assert_equal %i[classrooms share students assignment], steps.map(&:key)
    assert_equal [ true, true, false, false ], steps.map(&:done)
    assert_equal [ nil, nil, 2, nil ], steps.map(&:progress)
    assert_equal 2, Start.done_count(facts(classrooms: 2, shared: true, students: 2))
  end

  test "5 students make the third step done, and never more than the goal" do
    third = Start.steps(facts(students: 5)).third
    assert third.done
    assert_equal Start::STUDENTS_GOAL, Start.steps(facts(students: 41)).third.progress
  end

  test "no classroom: the first step is not done" do
    assert_not Start.steps(facts(classrooms: 0, first_classroom: nil)).first.done
    assert_equal 0, Start.done_count(facts(classrooms: 0, first_classroom: nil))
  end

  test "visible until the first assignment is given, whatever the other steps" do
    assert Start.visible?(facts)
    assert Start.visible?(facts(shared: true, students: 9))
    assert_not Start.visible?(facts(assigned: true))
  end

  test "the install invitation waits for the first active class and the end of the getting started" do
    assert Start.install_invite?(facts(assigned: true, active_class: true))
    assert_not Start.install_invite?(facts(assigned: true, active_class: false))
    assert_not Start.install_invite?(facts(assigned: false, active_class: true))
  end
end
