require "test_helper"

# UDR-0139 §3.4, refonte-page-lecon (CA-07, CA-08): the teacher assigns an exercise from the lesson page, for the classrooms
# they teach only. A whole-lesson exercise is assigned the same way.
class Classroom::AssignFromLessonTest < ActionDispatch::IntegrationTest
  setup do
    @course = create_course(name: "Thalès")
    @notions = Array.new(2) { |index| create_essential(course: @course, name: "Notion #{index + 1}", position: index + 1) }
    @exercises = @notions.map { |essential| create_exercise(essential:) }
    @wide = create_lesson_wide_exercise(course: @course)
    @classroom = create_classroom(name: "3ème 1", level: @course.level, series: @course.series)
    @foreign = create_classroom(name: "3ème 2", level: @course.level, series: @course.series, school: @classroom.school)
    @teacher = create_teacher(material: @course.material, classrooms: [ @classroom ])
    Repositories::Classroom::SessionDaysRepository.new.replace(teacher_id: @teacher.id, classroom_id: @classroom.id, weekdays: [ 1, 4 ],
                                                                at: Time.current)
    sign_in_as @teacher
  end

  # sujet-avant-de-commencer : les bascules sont sur la page de lecture de la feuille, plus sur la leçon.
  def sheet_path(exercise) = course_sheet_path(@course.slug, exercise.essential ? "notion-#{exercise.essential.slug}" : "toute-la-lecon")
  def toggle_id(classroom, exercise) = "assignment_#{classroom.public_id}_Exercise_#{exercise.public_id}"
  def assign(exercise, classroom = @classroom, **options)
    post classroom_assignments_path(classroom.public_id),
         params: { assignment: { assignable_type: "Exercise", assignable_key: exercise.public_id }, compact: "1" }, **options
  end

  # CA-07
  test "the sheet choice uses the batch route and shows the assignment due on the next session" do
    travel_to Time.zone.local(2026, 10, 5, 10) do
      get sheet_path(@exercises[1])
      assert_select "##{toggle_id(@classroom, @exercises[1])}", text: /Assigner.*pour jeu\. 8 oct\./m

      assert_difference -> { Orm::ClassroomAssignment.where(status: "active").count }, 1 do
        post classroom_assignment_batches_path(@classroom.public_id),
             params: { exercise_public_ids: [ @exercises[1].public_id ], expected_due_on: "2026-10-08" }, as: :turbo_stream
      end

      assert_response :success
      assignment = Orm::ClassroomAssignment.find_by!(assignable_type: "Exercise", assignable_id: @exercises[1].id)
      assert_equal [ @classroom.id, "active", Date.new(2026, 10, 8) ], [ assignment.classroom_id, assignment.status, assignment.due_on ]
      assert_select "turbo-stream[action=replace][target='#{toggle_id(@classroom, @exercises[1])}']" do
        assert_select "template", text: /#{I18n.t("classroom.assignments.card_assign.assigned")}/
      end

      get sheet_path(@exercises[1])
      assert_select "##{toggle_id(@classroom, @exercises[1])}", text: /#{I18n.t("classroom.assignments.card_assign.assigned")}/
      get sheet_path(@exercises[0])
      assert_select "##{toggle_id(@classroom, @exercises[0])}", text: /Assigner/
    end
  end

  test "an exercise of the whole lesson is assigned the same way" do
    assert_difference -> { Orm::ClassroomAssignment.count }, 1 do
      assign(@wide, as: :turbo_stream)
    end

    assert_response :success
    get sheet_path(@wide)
    assert_select "##{toggle_id(@classroom, @wide)}", text: /#{I18n.t("classroom.assignments.toggle.assigned")}/
  end

  test "the whole-lesson rows carry a toggle for each classroom the teacher teaches" do
    get sheet_path(@wide)

    assert_select ".ps-sheet#toute-la-lecon ##{toggle_id(@classroom, @wide)}"
  end

  test "the page lists only the classrooms the teacher teaches" do
    get sheet_path(@exercises[0])

    assert_select "[id^='assignment_#{@foreign.public_id}']", 0
    assert_select "##{toggle_id(@classroom, @exercises[0])}"
  end

  # CA-08
  test "assigning to a classroom the teacher does not teach is a 403 and creates nothing" do
    assert_no_difference -> { Orm::ClassroomAssignment.count } do
      assign(@exercises[1], @foreign, as: :turbo_stream)
    end

    assert_response :forbidden
  end
end
