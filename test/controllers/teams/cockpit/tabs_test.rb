require "test_helper"

# Pilotage produit, Lot 0 (UDR « cockpit de l'équipe » §3) puis vague 2 Lot 0 : cinq onglets sous /teams/dashboard (avec le Cockpit : six ; « Support et santé », vague 4, a sa propre adresse et son propre test), équipe seule (404 sinon),
# semaine choisie par `week` (inconnue ou non close : la dernière semaine close), vacances lues du référentiel.
class Teams::Cockpit::TabsTest < ActionDispatch::IntegrationTest
  TODAY = Time.zone.local(2026, 12, 9, 10) # un mercredi : la dernière semaine close est celle du 30 nov.
  TABS = { retention: :team_dashboard_retention_path, funnel: :team_dashboard_funnel_path, school_health: :team_dashboard_school_health_path,
           features: :team_dashboard_features_path, contents: :team_dashboard_contents_path }.freeze

  setup do
    @member = create_team_member
    travel_to TODAY
  end

  def tab_path(key, **) = public_send(TABS.fetch(key), **)

  test "the five routes keep the address of the dashboard as their root" do
    assert_equal "/teams/dashboard/retention", team_dashboard_retention_path
    assert_equal "/teams/dashboard/funnel", team_dashboard_funnel_path
    assert_equal "/teams/dashboard/school_health", team_dashboard_school_health_path
    assert_equal "/teams/dashboard/features", team_dashboard_features_path
    assert_equal "/teams/dashboard/contents", team_dashboard_contents_path
  end

  test "a school admin, a teacher and a student receive a 404 on each tab, a visitor is sent to log in" do
    [ create_school_admin, create_teacher, create_student ].each do |user|
      sign_in_as user
      TABS.each_key do |key|
        get tab_path(key)

        assert_response :not_found, "#{key} for #{user.role}"
      end
      sign_out
    end
    get tab_path(:retention)

    assert_redirected_to new_session_path
  end

  test "each tab shows its title, the nine tabs with the open one current, the last closed week and the empty state" do
    sign_in_as @member

    TABS.each_key do |key|
      get tab_path(key)

      assert_response :success
      assert_select "main h1", I18n.t("teams.cockpit.#{key.to_s.pluralize}.show.title")
      assert_select "main header p", text: /Semaine du 30 nov\./
      assert_select "nav[aria-label='Onglets du Cockpit'] a", 9
      assert_select "nav[aria-label='Onglets du Cockpit'] a[aria-current=page]", 1
      assert_select "nav[aria-label='Onglets du Cockpit'] a[aria-current=page][href='#{tab_path(key)}']"
      assert_select "nav[aria-label='Onglets du Cockpit'] a[href='#{team_dashboard_path}']", text: "Cockpit"
      assert_select "main", text: /Pas encore de données sur cette semaine/
    end
  end

  test "each of the five tabs links to Activité" do
    sign_in_as @member

    TABS.each_key do |key|
      get tab_path(key)

      assert_select "nav[aria-label='Onglets du Cockpit'] a[href='#{team_dashboard_activity_path}']", { text: "Activité", count: 1 }, key.to_s
    end
  end

  test "the nine tabs are in order, Activité right after Cockpit, Utilisateurs before Support et santé, the two tabs of the second wave after Établissements and Support et santé last, in a strip that scrolls sideways at 390 px" do
    sign_in_as @member

    get team_dashboard_features_path

    assert_equal [ "Cockpit", "Activité", "Rétention", "Entonnoirs", "Établissements", "Fonctionnalités", "Contenus", "Utilisateurs", "Support et santé" ],
                 css_select("nav[aria-label='Onglets du Cockpit'] a").map { it.text.strip }
    assert_select "nav[aria-label='Onglets du Cockpit'] ul.overflow-x-auto"
  end

  test "the navigation entry reads « Cockpit » and stays current on a tab" do
    sign_in_as @member

    get team_dashboard_retention_path

    assert_select "nav#sidebar_secondary a[aria-current=page], aside nav a[aria-current=page]", text: "Cockpit"
  end

  test "the week picker lists the 12 last closed weeks, the chosen one selected; the address is shareable" do
    sign_in_as @member

    get team_dashboard_funnel_path(week: "2026-11-16")

    assert_select "form[method=get][action='#{team_dashboard_funnel_path}'] select#cockpit_week option", 12
    assert_select "select#cockpit_week option[selected][value='2026-11-16']", text: "Semaine du 16 nov."
    assert_select "select#cockpit_week option[value='2026-11-30']"
    assert_select "select#cockpit_week option[value='2026-12-07']", 0
    assert_select "main header p", text: /Semaine du 16 nov\./
    assert_select "nav[aria-label='Onglets du Cockpit'] a[href='#{team_dashboard_retention_path(week: '2026-11-16')}']"
  end

  test "an unknown, malformed, array or current-week parameter falls back to the last closed week" do
    sign_in_as @member

    [ "nonsense", "2026-12-07", "2019-01-07", "2026-11-18" ].each do |value|
      get team_dashboard_retention_path(week: value)

      assert_select "select#cockpit_week option[selected][value='2026-11-30']", 1, value
    end
    get "#{team_dashboard_retention_path}?week[]=2026-11-16"

    assert_select "select#cockpit_week option[selected][value='2026-11-30']", 1
  end

  test "a holiday week is labelled « vacances » in the picker and in the header" do
    Orm::SchoolHoliday.create!(starts_on: Date.new(2026, 11, 30), ends_on: Date.new(2026, 12, 6), label: "Fictives")
    sign_in_as @member

    get team_dashboard_retention_path

    assert_select "select#cockpit_week option[value='2026-11-30']", text: "Semaine du 30 nov. · vacances"
    assert_select "main header p", text: /Semaine du 30 nov\. · vacances/
  end

  test "the header says when the figures stop, once a daily count exists" do
    Orm::AnalyticsDailyCount.create!(day: Date.new(2026, 12, 8), name: "active_day")
    sign_in_as @member

    get team_dashboard_retention_path

    assert_select "main header p", text: /Chiffres arrêtés le 09\/12\/2026 00:00/
  end

  test "without any daily count the header says so" do
    sign_in_as @member

    get team_dashboard_retention_path

    assert_select "main header p", text: /Aucun cumul nocturne pour l'instant/
  end
end
