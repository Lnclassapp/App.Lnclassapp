require "test_helper"

# CP-16 to CP-18 (ADR-0063, UDR-0050): « Croissance », /teams/growth, for the team only, reached from the team home; no
# navigation entry (UDR-0006: 5 destinations), and /teams/dashboard untouched.
class Teams::GrowthControllerTest < ActionDispatch::IntegrationTest
  SCOPE = "teams.growth.show".freeze

  setup do
    @member = create_team_member(team_role: "content")
    @school = create_school(name: "Lycée Classique d'Abidjan")
    @aya = create_teacher(school: @school, first_name: "Aya", last_name: "Koné")
    create_referral(referrer: @aya)
    2.times { create_referral_share(user: @aya) }
  end

  test "CP-17, CP-18: the page reads k and its decomposition, the metrics, the referrers, the ranking and the requests" do
    create_join_request(school: @school)
    sign_in_as @member

    get teams_growth_path

    assert_response :success
    assert_select "h1", text: I18n.t("#{SCOPE}.title")
    assert_select "nav#growth_periods a[aria-current=page][href='#{teams_growth_path(period: 30)}']"
    assert_select "#growth_k", text: /#{I18n.t("#{SCOPE}.k_title")}/
    assert_select "#growth_k", text: /#{Regexp.escape(I18n.t("#{SCOPE}.target", target: "0,75", ambition: 2))}/
    assert_select "#growth_metrics li", 6
    assert_select "#growth_metrics", text: /#{I18n.t("#{SCOPE}.metrics.shares")}/
    assert_select "#growth_top_referrers li", text: /Aya Koné/
    assert_select "#growth_leaderboard li a[href='#{school_path(@school.public_id)}']", text: /Lycée Classique d'Abidjan/
    assert_select "#growth_pending a[href='#{school_path(@school.public_id)}']"
  end

  test "m8: k with one decimal, and a decomposition that multiplies back to it, percentages with a non-breaking space" do
    sign_in_as @member

    get teams_growth_path

    assert_select "#growth_k_value", text: "0,5"
    assert_select "#growth_k", text: /= 1 #{Regexp.escape(I18n.t("#{SCOPE}.k_unit"))} × 50\u00A0%/
    assert_select "#growth_metrics", text: /50\u00A0%/
  end

  test "the period is 7, 30 or 90 days; anything else reads 30" do
    sign_in_as @member

    get teams_growth_path(period: 7)
    assert_select "nav#growth_periods a[aria-current=page][href='#{teams_growth_path(period: 7)}']"
    get teams_growth_path(period: 1000)
    assert_select "nav#growth_periods a[aria-current=page][href='#{teams_growth_path(period: 30)}']"
  end

  test "m1: a period sent as an array or a hash reads 30, never a 500" do
    sign_in_as @member

    [ "period[]=7", "period[a]=7" ].each do |query|
      get "#{teams_growth_path}?#{query}"

      assert_response :success, query
      assert_select "nav#growth_periods a[aria-current=page][href='#{teams_growth_path(period: 30)}']"
    end
  end

  test "an empty platform reads dashes and empty states" do
    Orm::ReferralShare.delete_all
    Orm::Referral.delete_all
    Orm::TeacherSchool.delete_all
    sign_in_as @member

    get teams_growth_path

    assert_select "#growth_k", text: /—/
    assert_select "#growth_top_referrers", text: /#{I18n.t("#{SCOPE}.no_referrers")}/
    assert_select "#growth_leaderboard", text: /#{I18n.t("#{SCOPE}.no_schools")}/
    assert_select "#growth_pending", text: /#{I18n.t("#{SCOPE}.no_pending")}/
  end

  test "CP-18: a teacher and a student are refused in 403; no navigation entry leads here" do
    [ @aya, create_student(classroom: create_classroom(school: @school)) ].each do |user|
      sign_in_as user
      get teams_growth_path

      assert_response :forbidden
      sign_out
    end
    sign_in_as @member
    get team_home_path
    assert_select "#team_home_shortcuts a[href='#{teams_growth_path}']"
    assert_select "nav:not(#team_home_shortcuts) a[href='#{teams_growth_path}']", 0
    assert_not_includes NavigationHelper::DESTINATIONS.fetch(:team).map(&:second), :teams_growth_path
  end

  # Chantier entonnoir-aarrr (PRD §5, UDR entonnoir-aarrr) : les cinq étages AARRR des élèves inscrits sur la période.
  FUNNEL = "teams.growth.funnel".freeze

  test "the student funnel: alone against brought by the class, the steps, the delay, retention, referral, revenue, unmeasured" do
    travel_to Time.zone.local(2026, 11, 16, 12) # deux semaines d'inscription : vendredi 6 et vendredi 13
    classroom = create_classroom(school: @school)
    alone = create_student(classroom:, joined_via: "standard", created_at: 10.days.ago, first_name: "Aïcha")
    create_essential_read(student: alone)
    create_exercise_session(student: alone, status: "completed", score_percent: 80, completed_at: 8.days.ago)
    create_student(classroom:, joined_via: "link", created_at: 3.days.ago)
    sign_in_as @member

    get teams_growth_path

    assert_select "#growth_funnel h2", text: I18n.t("#{FUNNEL}.title")
    assert_select "#growth_funnel_steps th[scope=col]", text: I18n.t("#{FUNNEL}.columns.alone")
    assert_select "#growth_funnel_steps th[scope=col]", text: I18n.t("#{FUNNEL}.columns.classroom")
    assert_select "#growth_funnel_steps th[scope=col]", text: I18n.t("#{FUNNEL}.columns.none"), count: 0
    assert_select "#growth_funnel_steps tr#funnel_step_signed_up td", text: "2"
    assert_select "#growth_funnel_steps tr#funnel_step_passed_one", text: /50\u00A0%/
    assert_select "#growth_funnel_steps", text: /#{Regexp.escape(I18n.t("#{FUNNEL}.median", value: I18n.t("#{FUNNEL}.days", count: 2)))}/
    assert_select "#growth_funnel_retention tbody tr", 2
    assert_select "#growth_funnel_retention", text: /#{I18n.t("#{FUNNEL}.partial")}/, count: 0
    assert_select "#growth_funnel_retention tbody tr", text: /—/
    assert_select "#growth_funnel_referral a[href='#growth_k']"
    assert_select "#growth_funnel_revenue", text: /#{I18n.t("#{FUNNEL}.beta")}/
    assert_select "#growth_funnel_unmeasured li", 5
    assert_select "#growth_funnel", text: /Aïcha/, count: 0
  end

  test "the student funnel of an empty period: the empty sentence, no percentage, a column for students without a class" do
    travel_to Time.zone.local(2027, 1, 10, 12) # loin des cartes activées des fixtures (novembre 2026)
    sign_in_as @member

    get teams_growth_path(period: 7)

    assert_select "#growth_funnel_steps", text: /#{I18n.t("#{FUNNEL}.empty")}/
    assert_select "#growth_funnel_retention", text: /#{I18n.t("#{FUNNEL}.empty")}/
    assert_select "#growth_funnel_steps table", 0

    create_user(role: "student", created_at: 1.day.ago)
    create_user(role: "student", created_at: 7.days.ago + 1.hour) # dimanche 3 : sa semaine commence avant la période
    get teams_growth_path(period: 7)

    assert_select "#growth_funnel_retention tbody tr:first-child th", text: /#{I18n.t("#{FUNNEL}.partial")}/
    assert_select "#growth_funnel_retention tbody tr:last-child th", text: /#{I18n.t("#{FUNNEL}.partial")}/, count: 0

    assert_select "#growth_funnel_steps th[scope=col]", text: I18n.t("#{FUNNEL}.columns.none")
    assert_select "#growth_funnel_steps", text: /#{Regexp.escape(I18n.t("#{FUNNEL}.median", value: "—"))}/
    assert_select "#growth_funnel_revenue dd", text: "0", count: 2 # aucune carte activée ni abonné sur 7 jours
  end

  test "revenue once the beta is over: no beta badge" do
    stub_const(Entities::Billing::Offer, :BETA_ENDS_ON, Date.new(2026, 1, 1)) do
      sign_in_as @member
      get teams_growth_path

      assert_select "#growth_funnel_revenue", text: /#{I18n.t("#{FUNNEL}.beta")}/, count: 0
    end
  end

  test "lot E: the page reads the student k by classroom and school, without any student name" do
    classroom = create_classroom(school: @school, name: "3e B")
    attribute = ->(source, student) { Orm::SignupAttribution.create!(student:, classroom:, source:, created_at: 2.days.ago) }
    4.times { attribute.call("qr", create_student(first_name: "Zoumana", last_name: "Secretnom")) }
    2.times { attribute.call("student_invite", create_student(first_name: "Zoumana", last_name: "Secretnom")) }
    3.times { attribute.call("teacher_link", create_student) }
    attribute.call("cold", create_student)
    sign_in_as @member

    get teams_growth_path

    assert_response :success
    assert_select "#growth_signup_k"
    assert_select "#growth_signup_k_classrooms tbody tr", 1 do |rows|
      assert_equal "3e B", rows.first.at_css("th").children.first.text.squish
      assert_equal %w[10 4 2 3 0 1 0,6], rows.first.css("td").map { it.text.squish }
    end
    assert_select "#growth_signup_k_schools tbody tr", 1 do |rows|
      assert_equal %w[10 4 2 3 0 1 0,6], rows.first.css("td").map { it.text.squish }
    end
    assert_select "#growth_signup_k", text: /Mesuré depuis le/
    assert_select "#growth_signup_k_value", text: "0,6"
    assert_select "#growth_signup_k", text: /Seuil 0,5 à J\+14/
    assert_no_match(/Zoumana|Secretnom/, response.body)
  end

  test "lot E: an empty period says so" do
    sign_in_as @member

    get teams_growth_path

    assert_select "#growth_signup_k", text: /Aucune inscription attribuée sur la période\./
    assert_select "#growth_signup_k table", 0
  end

  test "lot E: more than 20 classrooms read « et N autres »" do
    22.times { |i| Orm::SignupAttribution.create!(student: create_student, classroom: create_classroom(name: "C#{i}"), source: "cold", created_at: 1.day.ago) }
    sign_in_as @member

    get teams_growth_path

    assert_select "#growth_signup_k", text: /et 2 autres/
  end
  test "an event opens the matching student phone list only inside the team area" do
    pupil = create_student(classroom: create_classroom, created_at: 2.days.ago)
    sign_in_as @member
    get teams_growth_path
    assert_select "#growth-contacts", count: 0
    get teams_growth_path(event: "signup", from: 3.days.ago.to_date.iso8601, to: Date.current.iso8601)
    assert_response :success
    assert_select "#growth-contacts a[href='tel:+225#{pupil.contact}']"
    assert_includes response.headers.fetch("Cache-Control"), "no-store"
    sign_out
    get teams_growth_path(event: "signup")
    assert_select "a[href^='tel:']", count: 0
  end

  test "an invalid or reversed custom period falls back to the default window with a visible alert" do
    sign_in_as create_team_member

    [ { from: "n'importe quoi", to: Date.current.iso8601 }, { from: Date.current.iso8601, to: 3.days.ago.to_date.iso8601 } ].each do |dates|
      get teams_growth_path(**dates)

      assert_response :success
      assert_select "p[role=alert]", text: I18n.t("teams.growth.activity.invalid")
    end
  end

  test "a known source and a campaign filter the activity, and a trimmed campaign is capped at 64 characters" do
    sign_in_as @member

    get teams_growth_path(source: "tiktok", campaign: "  #{'a' * 80}  ")

    assert_response :success
    assert_select "select[name=source] option[selected][value=tiktok]"
    assert_select "input[name=campaign][value='#{'a' * 64}']"
  end

  test "the phone list pages by 25 and offers the next page" do
    classroom = create_classroom
    26.times { create_student(classroom:, created_at: 1.day.ago) }
    sign_in_as @member

    get teams_growth_path(event: "signup")

    assert_select "#growth-contacts a[href^='tel:']", count: 25
    assert_select "#growth-contacts a[href*='after_id=']"
  end

  test "a reader without the right to see contacts gets the page without the phone list" do
    create_student(classroom: create_classroom, created_at: 1.day.ago)
    sign_in_as @member
    denied = Shared::Result.success(Policies::Identity::ReadUserPolicy::Access.new(show_contact: false))

    stub_any_instance(Policies::Identity::ReadUserPolicy, :call, ->(**) { denied }) { get teams_growth_path(event: "signup") }

    assert_response :success
    assert_select "#growth-contacts", count: 0
  end
end
