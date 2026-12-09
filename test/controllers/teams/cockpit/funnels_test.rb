require "test_helper"

# Pilotage produit, Lot C : l'onglet « Entonnoirs » (équipe seule). Bascule Enseignants (défaut) / Élèves.
class Teams::Cockpit::FunnelsTest < ActionDispatch::IntegrationTest
  TODAY = Time.zone.local(2026, 12, 9, 10) # dernière semaine close : celle du 30 nov. ; cohorte du 9 nov. au 6 déc.
  SIGNUP = Time.utc(2026, 11, 12, 9)

  setup do
    @member = create_team_member
    travel_to TODAY
  end

  def seed_teacher(id, steps:, flow: "standard")
    log_event("signup_completed", at: SIGNUP, user_id: id, role: "teacher", school_id: 1, properties: { flow: }, dedup_key: "user:#{id}")
    log_event("class_created", at: SIGNUP + 1.hour, user_id: id, role: "teacher", classroom_id: 100 + id, dedup_key: "class:#{id}") if steps >= 3
    log_event("class_link_shared", at: SIGNUP + 2.hours, user_id: id, role: "teacher", classroom_id: 100 + id, dedup_key: "share:#{id}") if steps >= 4
    return unless steps >= 5

    5.times { |n| log_event("signup_completed", at: SIGNUP + 1.day, user_id: (id * 100) + n, classroom_id: 100 + id, dedup_key: "user:#{(id * 100) + n}") }
  end

  # Gherkin Entonnoir : choisit ses classes, partage le lien, voit 5 élèves s'inscrire, sans devoir : s'arrête à l'étape 5.
  test "a teacher with 5 students and no assignment stops at step 5 and is not counted at the first assignment" do
    seed_teacher(1, steps: 5)
    sign_in_as @member

    get team_dashboard_funnel_path

    assert_response :success
    assert_select "main h1", "Entonnoirs"
    assert_select "main h2", "De l'enseignant au premier exercice"
    assert_select "ol#funnel > li", 7
    assert_select "ol#funnel > li:nth-child(5)", text: /5 élèves inscrits.*1/m
    assert_select "ol#funnel > li:nth-child(6)", text: /1er devoir donné.*0/m
    assert_select "main", text: /Pas encore de données/, count: 0
  end

  test "an arrival channel outside the list reads « Autre »" do
    seed_teacher(1, steps: 3, flow: "<b>weird</b>")
    sign_in_as @member

    get team_dashboard_funnel_path

    assert_select "#channels tbody tr", 1
    assert_select "#channels tbody tr", text: /Autre/
    assert_select "#channels", text: /weird/, count: 0
  end

  test "the first step shows 100 percent; the next ones show the share of the previous step and the median days" do
    seed_teacher(1, steps: 5)
    seed_teacher(2, steps: 3)
    sign_in_as @member

    get team_dashboard_funnel_path

    assert_select "ol#funnel > li:nth-child(1)", text: /2.*100\s%/m
    assert_select "ol#funnel > li:nth-child(4)", text: /50\s% de l'étape précédente/
    assert_select "ol#funnel > li:nth-child(5)", text: /médiane 1 j/
    assert_select "[style]", 0
  end

  test "the two biggest drops and the arrival channel table are shown" do
    seed_teacher(1, steps: 5, flow: "colleague")
    seed_teacher(2, steps: 3)
    seed_teacher(3, steps: 3)
    sign_in_as @member

    get team_dashboard_funnel_path

    assert_select "section#drops li", 2
    assert_select "table caption.sr-only"
    assert_select "table tbody tr", 2
    assert_select "table tbody tr:first-child td:first-child", text: "Recherche de l'école"
  end

  test "without any teacher signup the empty state is shown, not 0 percent" do
    sign_in_as @member

    get team_dashboard_funnel_path

    assert_select "main", text: /Pas encore de données sur cette semaine/
  end

  test "the students toggle reads the existing student funnel" do
    5.times { |n| log_event("signup_completed", at: SIGNUP, user_id: 500 + n, role: "student", dedup_key: "user:#{500 + n}") }
    sign_in_as @member

    get team_dashboard_funnel_path(population: "students")

    assert_response :success
    assert_select "a[aria-current=true]", text: "Élèves"
    assert_select "ol#funnel > li", 6
    assert_select "ol#funnel > li:nth-child(2)", text: /5/
  end

  test "an unknown population falls back to teachers; the toggle keeps the chosen week" do
    sign_in_as @member

    get team_dashboard_funnel_path(population: "x", week: "2026-11-23")

    assert_select "a[href='#{team_dashboard_funnel_path(population: 'students', week: '2026-11-23')}']", text: "Élèves"
    assert_select "a[aria-current=true]", text: "Enseignants"
  end

  test "a direction account receives a 404" do
    sign_in_as create_school_admin

    get team_dashboard_funnel_path

    assert_response :not_found
  end
end
