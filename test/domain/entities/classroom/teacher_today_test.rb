require "test_helper"

# Pilotage produit, Lot I (UDR « accueil enseignant ») §3.2 : « À faire aujourd'hui », jusqu'à un geste par classe (relancer,
# revoir une question, donner le prochain devoir), les seuils étant les constantes du domaine.
class Entities::Classroom::TeacherTodayTest < ActiveSupport::TestCase
  Today = Entities::Classroom::TeacherToday
  TODAY = Date.new(2026, 12, 9)

  def question(number, correct, answered) = Today::Question.new(number:, correct:, answered:)

  def chase(missing: 3, due_on: TODAY - 1, reminded_today: false, title: "Compter les syllabes")
    Today::Overdue.new(assignment_public_id: "a#{missing}#{due_on.day}", title:, due_on:, missing:, reminded_today:)
  end

  def remediation(questions: [ question(1, 1, 4), question(2, 2, 4) ], exercise: true, viewed_after_due: false, due_on: TODAY - 1)
    Today::Remediation.new(assignment_public_id: "r1", due_on:, questions:, exercise:, viewed_after_due:)
  end

  def facts(name: "Tle D", present: 10, active: 0, last: nil, overdue: nil, remediation: nil, public_id: nil)
    Today::Facts.new(public_id: public_id || "c-#{name}", name:, level_short: "Tle", level_slug: "tle", series_slug: "d",
                     present:, active_assignments: active, last_assigned_on: last, overdue:, remediation:)
  end

  def gestures(*classrooms) = Today.gestures(classrooms:, today: TODAY)

  test "the thresholds are the documented ones" do
    assert_equal [ 7, 50, 4, 14 ], [ Today::ASSIGN_NEXT_AFTER_DAYS, Today::REMEDIATE_MAX_RATE, Today::REMEDIATE_MIN_ANSWERS, Today::WINDOW_DAYS ]
  end

  test "chase: an overdue assignment with students who did not hand in, the number and the assignment come from the domain" do
    gesture = gestures(facts(overdue: chase(missing: 8))).sole

    assert_equal [ :chase, "Tle D", 8, "Compter les syllabes", TODAY - 1 ],
                 [ gesture.kind, gesture.classroom_name, gesture.count, gesture.assignment_title, gesture.due_on ]
  end

  test "chase: dropped when the teacher already reminded this assignment today, nobody missing, or past the 14 days window" do
    assert_empty gestures(facts(overdue: chase(reminded_today: true)))
    assert_empty gestures(facts(overdue: chase(missing: 0)))
    assert_empty gestures(facts(overdue: chase(due_on: TODAY - 15)))
    assert_equal :chase, gestures(facts(overdue: chase(due_on: TODAY - 14))).sole.kind
  end

  test "remediate: the weakest question at 50 percent at most over at least 4 answers, with an exercise ready" do
    gesture = gestures(facts(remediation: remediation(questions: [ question(1, 4, 4), question(2, 3, 4), question(3, 2, 4), question(4, 2, 4) ]))).sole

    # Q3 and Q4 tie at 50 %: the first one is kept.
    assert_equal [ :remediate, 3, 2, 4 ], [ gesture.kind, gesture.question_number, gesture.count, gesture.answered ]
  end

  test "remediate: 51 percent is out, 3 answers are out, no exercise is out, a follow-up opened after the due date is out" do
    assert_empty gestures(facts(remediation: remediation(questions: [ question(1, 51, 100) ])))
    assert_empty gestures(facts(remediation: remediation(questions: [ question(1, 1, 3) ])))
    assert_empty gestures(facts(remediation: remediation(exercise: false)))
    assert_empty gestures(facts(remediation: remediation(viewed_after_due: true)))
    assert_empty gestures(facts(remediation: remediation(questions: [ question(1, 0, 0), question(2, 4, 4) ])))
    assert_empty gestures(facts(remediation: remediation(questions: [])))
    assert_equal :remediate, gestures(facts(remediation: remediation(questions: [ question(1, 50, 100) ]))).sole.kind
    assert_empty gestures(facts(remediation: remediation(due_on: TODAY - 15)))
  end

  test "assign next: students, nothing active, last assignment seven days ago or more" do
    gesture = gestures(facts(last: TODAY - 9)).sole

    assert_equal [ :assign_next, 9 ], [ gesture.kind, gesture.count ]
    assert_equal :assign_next, gestures(facts(last: TODAY - 7)).sole.kind
    assert_empty gestures(facts(last: TODAY - 6))
    assert_empty gestures(facts(last: TODAY - 9, active: 1))
    assert_empty gestures(facts(last: TODAY - 9, present: 0))
    assert_empty gestures(facts(last: nil)), "a classroom without any assignment belongs to the getting started list"
  end

  test "one gesture per classroom: chase, then remediate, then assign next" do
    all = facts(overdue: chase, remediation: remediation, last: TODAY - 9)
    remediate = facts(remediation: remediation, last: TODAY - 9)

    assert_equal [ :chase ], gestures(all).map(&:kind)
    assert_equal [ :remediate ], gestures(remediate).map(&:kind)
  end

  test "a reminded chase falls back to the next kind of the same classroom" do
    assert_equal [ :assign_next ], gestures(facts(overdue: chase(reminded_today: true), last: TODAY - 9)).map(&:kind)
  end

  test "sorted by kind, then by decreasing size, then by the given order" do
    list = gestures(
      facts(name: "A", last: TODAY - 8), facts(name: "B", last: TODAY - 20),
      facts(name: "C", remediation: remediation(questions: [ question(2, 1, 4) ])),
      facts(name: "D", overdue: chase(missing: 2)), facts(name: "E", overdue: chase(missing: 9)),
      facts(name: "F", overdue: chase(missing: 2))
    )

    assert_equal %w[E D F C B A], list.map(&:classroom_name)
  end

  test "no classroom, no gesture" do
    assert_empty gestures
  end
end
