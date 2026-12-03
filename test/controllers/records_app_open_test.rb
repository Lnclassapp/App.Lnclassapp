require "test_helper"

# Chantier demarrage-app (ADR-0082 §4.3, amendement hors-connexion) : le programme d'arrière-plan ouvre directement l'accueil
# retenu, « /student?source=app » ; l'ouverture y est datée comme sur « / », une fois, et nulle part sans le paramètre.
class RecordsAppOpenTest < ActionDispatch::IntegrationTest
  test "a student whose app opens straight on their home has their account dated at the server's time, page served" do
    student = create_student(classroom: create_classroom)
    sign_in_as student
    opened_at = Time.current.change(usec: 0)

    travel_to(opened_at) { get student_home_path(source: "app") }

    assert_response :success
    assert_equal opened_at, student.reload.app_opened_at
  end

  test "a teacher whose app opens straight on their home is dated too" do
    teacher = create_teacher
    sign_in_as teacher
    opened_at = Time.current.change(usec: 0)

    travel_to(opened_at) { get teacher_home_path(source: "app") }

    assert_equal opened_at, teacher.reload.app_opened_at
  end

  test "the same home without the parameter, or with another source, dates nothing" do
    student = create_student(classroom: create_classroom)
    sign_in_as student

    [ nil, "other" ].each do |source|
      assert_no_queries_match(/\A\s*UPDATE\s+"users"/i) { get student_home_path(source:) }

      assert_response :success
    end
    assert_nil student.reload.app_opened_at
  end

  test "a visitor sent to the sign-in by « /student?source=app » is not dated, and nothing is written" do
    assert_no_queries_match(/\A\s*UPDATE\s+"users"/i) { get student_home_path(source: "app") }

    assert_response :redirect
  end

  test "« /?source=app » still dates the account once, then sends to the home" do
    student = create_student(classroom: create_classroom)
    sign_in_as student

    get root_path(source: "app")

    assert_redirected_to student_home_path
    assert_not_nil student.reload.app_opened_at
  end
end
