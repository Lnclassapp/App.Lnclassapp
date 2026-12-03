require "test_helper"

class Catalog::RevisionSheetsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @level = create_level(name: "Terminale")
    @series = create_series(name: "Série D")
    @material = create_material(name: "Mathématiques du pilote")
    @course = create_course(level: @level, series: @series, material: @material, name: "Dérivées")
  end

  test "CA-10: lists only accessible published lessons with a revision sheet" do
    create_sheet(@course)
    common = create_course(level: @level, material: @material)
    create_sheet(common)
    other_level = create_course(level: create_level)
    create_sheet(other_level)
    other_series = create_course(level: @level, series: create_series(name: "Série A"))
    create_sheet(other_series)
    draft_course = create_course(level: @level, status: "draft")
    create_sheet(draft_course)
    no_sheet = create_course(level: @level)
    create_essential(course: no_sheet)
    draft_sheet = create_course(level: @level)
    create_sheet(draft_sheet, status: "draft")
    sign_in_as create_student_for(@course)

    get student_revision_sheets_path

    assert_response :success
    assert_select "#revision_sheets a[href=?]", course_fiche_path(@course.slug, from: "revision_sheets"), text: /Dérivées/
    assert_select "#revision_sheets a", count: 2
    assert_select "#revision_sheets", text: /Terminale Série D.*Mathématiques/m

    get course_fiche_path(@course.slug, from: "revision_sheets")

    assert_response :success
    assert_select "#inner_back[href=?]", student_revision_sheets_path
  end

  test "CA-10: displays an explicit empty state for a student with no published sheet" do
    sign_in_as create_student_for(@course)

    get student_revision_sheets_path

    assert_response :success
    assert_select "#revision_sheets_empty", text: /Aucune fiche de révision/
  end

  test "returns to the selected page of the revision sheet list" do
    create_sheet(@course)
    other = create_course(level: @level, material: @material, name: "Intégrales")
    create_sheet(other)
    sign_in_as create_student_for(@course)

    stub_const(Queries::Catalog::CourseCatalogQuery, :PER_PAGE, 1) do
      get student_revision_sheets_path(page: 2)
      assert_response :success
      assert_select "#revision_sheets a[href=?]", course_fiche_path(other.slug, from: "revision_sheets", page: 2)
    end

    get course_fiche_path(other.slug, from: "revision_sheets", page: 2)
    assert_select "#inner_back[href=?]", student_revision_sheets_path(page: 2)
  end

  test "uses standard authentication and restricts the list to students" do
    get student_revision_sheets_path
    assert_redirected_to new_session_path

    sign_in_as create_team_member
    get student_revision_sheets_path
    assert_response :forbidden
  end

  private

  def create_sheet(course, **attributes)
    create_essential(course:, sheet: { "remember" => "Dans cette leçon, on révise une notion." }, **attributes)
  end
end
