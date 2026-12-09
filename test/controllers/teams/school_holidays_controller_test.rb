require "test_helper"

# Pilotage produit, Lot 0 (PRD « Semaine scolaire et vacances ») : l'équipe saisit les vacances dans le référentiel ; une fin avant le
# début est refusée sans rien écrire ; un enseignant ou une direction reçoit une page introuvable.
class Teams::SchoolHolidaysControllerTest < ActionDispatch::IntegrationTest
  setup do
    @member = create_team_member
  end

  def holiday_params(starts_on: "2026-12-21", ends_on: "2027-01-03", label: "Noël 2026")
    { school_holiday: { starts_on:, ends_on:, label: } }
  end

  test "the team adds a period: back to the section, the period listed" do
    sign_in_as @member

    post school_holidays_path, params: holiday_params

    assert_redirected_to teams_referential_path(anchor: "vacances")
    assert_equal [ [ Date.new(2026, 12, 21), Date.new(2027, 1, 3), "Noël 2026" ] ], Orm::SchoolHoliday.pluck(:starts_on, :ends_on, :label)
    follow_redirect!
    assert_select "section#vacances h2", "Vacances scolaires"
    assert_select "section#vacances li", text: /Noël 2026/
  end

  test "an end before the start is refused with a message, nothing is written" do
    sign_in_as @member

    post school_holidays_path, params: holiday_params(starts_on: "2026-12-21", ends_on: "2026-12-20")

    assert_response :unprocessable_entity
    assert_select "section#vacances", text: /La fin ne peut pas précéder le début\./
    assert_select "form#school-holiday-form input[name='school_holiday[label]'][value='Noël 2026']"
    assert_equal 0, Orm::SchoolHoliday.count
  end

  test "a missing label is refused, a label of 61 characters too" do
    sign_in_as @member

    post school_holidays_path, params: holiday_params(label: " ")
    assert_response :unprocessable_entity
    post school_holidays_path, params: holiday_params(label: "x" * 61)
    assert_response :unprocessable_entity

    assert_equal 0, Orm::SchoolHoliday.count
  end

  test "the team removes a period" do
    holiday = Orm::SchoolHoliday.create!(starts_on: Date.new(2026, 12, 21), ends_on: Date.new(2027, 1, 3), label: "Noël 2026")
    sign_in_as @member

    delete school_holiday_path(holiday)

    assert_redirected_to teams_referential_path(anchor: "vacances")
    assert_equal 0, Orm::SchoolHoliday.count
  end

  test "removing an unknown period is a 404" do
    sign_in_as @member

    delete school_holiday_path("unknown")

    assert_response :not_found
  end

  test "a teacher, a school admin and a student receive a 404 and nothing is written or removed" do
    holiday = Orm::SchoolHoliday.create!(starts_on: Date.new(2026, 12, 21), ends_on: Date.new(2027, 1, 3), label: "Noël 2026")
    [ create_teacher, create_school_admin, create_student ].each do |user|
      sign_in_as user

      post school_holidays_path, params: holiday_params
      assert_response :not_found
      delete school_holiday_path(holiday)
      assert_response :not_found
      sign_out
    end

    assert_equal [ "Noël 2026" ], Orm::SchoolHoliday.pluck(:label)
  end
end
