require "test_helper"

# TR-09, CA-25 (UDR-0018): the team home. Pilotage produit, vague 2, Lot H: « À traiter » first (reports, teachers without a code,
# deletion requests), then the pulse of the week against the same days of S-1, three figures, « Créer » and the three searches.
# The referential has its own page since UDR-0068 §3.4 (RE-05).
class Teams::HomesControllerTest < ActionDispatch::IntegrationTest
  TUESDAY = Time.zone.local(2026, 12, 8, 10)

  setup do
    @member = create_team_member(first_name: "Aya")
  end

  def tl(key, **) = I18n.t("teams.homes.#{key}", **)
  def including(text) = /#{Regexp.escape(text)}/

  test "FU-02: the team home is named « Accueil · Équipe · Lnclass »" do
    sign_in_as @member

    get team_home_path

    assert_select "title", "Accueil · Équipe · Lnclass"
  end

  test "a teacher, a student and a school admin receive 403" do
    [ create_teacher, create_student, create_user(role: "school_admin") ].each do |user|
      sign_in_as user

      get team_home_path
      assert_response :forbidden
      sign_out
    end
  end

  test "a team member whose second factor is not verified is sent to the second factor" do
    post session_path, params: { session: { contact: @member.contact, pin: "2468" } }

    get team_home_path

    assert_redirected_to new_identity_second_factor_path
  end

    def deletion_request(requested_on, status: "pending")
    closed = { closed_at: Time.current, closed_by: @member } unless status == "pending"
    Orm::AccountDeletionRequest.create!(user: create_student, requested_on:, recorded_by: @member, status:, **closed.to_h)
  end

  def report(author: create_student, at: 2.days.ago, name: nil)
    classroom = create_classroom(study_room_pilot: true)
    post = Orm::StudyRoomPost.create!(classroom:, kind: "message", body: "À instruire", author_id: author.id)
    Orm::StudyRoomReport.create!(study_room_post: post, reporter: create_student(classroom:), created_at: at)
    post
  end

  def inbox_rows = css_select("#team_home_inbox li")

  # ---- « À traiter » ----------------------------------------------------------------------------------------------------

  test "the inbox lists the three kinds, oldest first, each with its account, its age and the screen that treats it" do
    travel_to TUESDAY do
      post = report(author: create_student(first_name: "Aya", last_name: "Koné"), at: 2.days.ago)
      school = create_school(name: "Lycée de Bouaké")
      create_join_request(school:, teacher: create_teacher(school: nil, first_name: "Kofi", last_name: "Yao"), created_at: 5.days.ago)
      deletion_request(Date.new(2026, 12, 8))
      sign_in_as @member

      get team_home_path

      assert_response :success
      assert_select "#team_home_inbox h2", tl("show.inbox.title_count", count: 3)
      assert_equal [ tl("show.inbox.kinds.pending_teacher.title"), tl("show.inbox.kinds.study_room_report.title"),
                     tl("show.inbox.kinds.deletion_request.title") ], css_select("#team_home_inbox li [data-title]").map { it.text.strip }
      assert_select "#team_home_inbox li", text: including("Kofi Yao · Lycée de Bouaké")
      assert_select "#team_home_inbox li", text: including(tl("show.inbox.age", count: 5))
      assert_select "#team_home_inbox li", text: including("Aya Koné")
      assert_select "#team_home_inbox li", text: including(tl("show.inbox.age", count: 2))
      assert_select "#team_home_inbox li", text: including(tl("show.inbox.age_today"))
      assert_select "#team_home_inbox a[href='#{school_path(school.public_id)}']", text: including(tl("show.inbox.kinds.pending_teacher.action"))
      assert_select "#team_home_inbox a[href='#{teams_study_room_reports_path}']", text: including(tl("show.inbox.kinds.study_room_report.action"))
      assert_select "#team_home_inbox a[href='#{teams_deletion_requests_path}']", text: including(tl("show.inbox.kinds.deletion_request.action"))
      assert_select "#team_home_inbox li[data-kind=study_room_report][data-reference='#{post.public_id}']"
      assert_select "#team_home_inbox_empty", 0
    end
  end

  test "a deletion line says its due date, amber from the 25th day, « En retard » from the 31st" do
    deletion_request(Date.new(2026, 9, 1))
    sign_in_as @member
    due = I18n.l(Date.new(2026, 10, 1), format: :due_short)

    { 24 => [ "before", 0 ], 25 => [ "before", 1 ], 31 => [ "late", 1 ] }.each do |day, (key, amber)|
      travel_to Time.zone.local(2026, 9, 1, 10) + day.days do
        get team_home_path

        assert_select "#team_home_inbox span", I18n.t("teams.deletion_requests.due.#{key}", date: due)
        assert_select "#team_home_inbox span.bg-warning-soft", amber
      end
    end
  end

  test "only the first three lines show, the others fold under « Voir plus (n) »" do
    5.times { |index| create_join_request(created_at: (index + 1).days.ago) }
    sign_in_as @member

    get team_home_path

    assert_select "#team_home_inbox h2", tl("show.inbox.title_count", count: 5)
    assert_select "#team_home_inbox > ul > li", 3
    assert_select "#team_home_inbox details#team_home_inbox_more summary", text: including(tl("show.inbox.more", count: 2))
    assert_select "#team_home_inbox details#team_home_inbox_more li", 2
  end

  test "with three lines or fewer there is no fold" do
    3.times { create_join_request }
    sign_in_as @member

    get team_home_path

    assert_select "#team_home_inbox li", 3
    assert_select "#team_home_inbox_more", 0
  end

  test "beyond the cap the count and the fold say « et plus »" do
    (Teams::HomesController::INBOX_CAP + 1).times { create_join_request }
    sign_in_as @member

    get team_home_path

    assert_select "#team_home_inbox h2", tl("show.inbox.title_count_capped", count: Teams::HomesController::INBOX_CAP)
    assert_select "#team_home_inbox li", Teams::HomesController::INBOX_CAP
    assert_select "#team_home_inbox_more summary", text: including(tl("show.inbox.more_capped", count: Teams::HomesController::INBOX_CAP - 3))
  end

  test "nothing to treat: « Rien à traiter » and one single link, to the Cockpit" do
    sign_in_as @member

    get team_home_path

    assert_select "#team_home_inbox_empty", text: including(tl("show.inbox.empty"))
    assert_select "#team_home_inbox a", 1
    assert_select "#team_home_inbox a[href='#{team_dashboard_path}']", text: including(tl("show.inbox.cockpit"))
    assert_select "#team_home_inbox li", 0
  end

  test "what is already treated is not in the inbox" do
    create_join_request(status: "approved")
    deletion_request(Date.current - 40, status: "processed")
    sign_in_as @member

    get team_home_path

    assert_select "#team_home_inbox_empty"
  end

  test "a content or field member is not shown the deletion requests, which only an admin treats" do
    deletion_request(Date.current - 2)
    create_join_request

    { "content" => 1, "field" => 1 }.each do |team_role, count|
      sign_in_as create_team_member(team_role:)
      get team_home_path

      assert_select "#team_home_inbox li", count
      assert_select "#team_home_inbox a[href='#{teams_deletion_requests_path}']", 0
      sign_out
    end
    sign_in_as @member
    get team_home_path

    assert_select "#team_home_inbox li", 2
  end

  # ---- le pouls, les trois chiffres -------------------------------------------------------------------------------------

  def learners(count, on:, first: 1) = count.times { |index| log_event("exercise_completed", at: on, user_id: first + index) }

  test "the pulse compares the week so far with the same days of S-1: +4 % at the same day" do
    travel_to TUESDAY do
      learners(26, on: Date.new(2026, 12, 8))
      learners(25, on: Date.new(2026, 12, 1), first: 1000)
      sign_in_as @member

      get team_home_path

      assert_select "#team_home_pulse h2", tl("show.pulse.title")
      assert_select "a#team_home_pulse_card[href='#{team_dashboard_path}']" do
        assert_select "*", text: including(tl("show.pulse.label", days: "lun.–mar."))
        assert_select "[data-value]", "26"
        assert_select "[data-change]", text: including("+4")
        assert_select "[data-change]", text: including(tl("show.pulse.same_day"))
        assert_select "*", text: including(tl("show.pulse.open"))
      end
    end
  end

  test "a fall reads with its minus sign and its arrow, never by colour alone" do
    travel_to TUESDAY do
      learners(50, on: Date.new(2026, 12, 8))
      learners(100, on: Date.new(2026, 12, 1), first: 1000)
      sign_in_as @member

      get team_home_path

      assert_select "[data-change]", text: including("↓ −50")
    end
  end

  test "without data a week earlier the change is a dash; without any data the value is a dash" do
    travel_to TUESDAY do
      learners(12, on: Date.new(2026, 12, 8))
      sign_in_as @member

      get team_home_path

      assert_select "[data-value]", "12"
      assert_select "[data-change]", text: including("—")
      assert_select "[data-change]", text: including(tl("show.pulse.no_comparison"))

      Orm::AnalyticsEvent.delete_all
      get team_home_path

      assert_select "[data-value]", "—"
    end
  end

  test "on a Monday the pulse covers one day, named once" do
    travel_to Time.zone.local(2026, 12, 7, 9) do
      sign_in_as @member

      get team_home_path

      assert_select "#team_home_pulse_card", text: including(tl("show.pulse.label", days: "lun."))
    end
  end

  test "the three figures: signups of today, active teachers of the week, schools at risk" do
    travel_to TUESDAY do
      log_signup(1, at: Time.zone.local(2026, 12, 8, 7), role: "student")
      log_signup(2, at: Time.zone.local(2026, 12, 8, 8), role: "teacher")
      log_signup(3, at: Time.zone.local(2026, 12, 7, 8), role: "student")
      2.times { |index| Orm::AnalyticsWeeklyActive.create!(week_start: Date.new(2026, 12, 7), user_id: 50 + index, role: "teacher") }
      last_closed = Entities::Analytics::SchoolWeek.new(monday: Date.new(2026, 11, 30))
      school = create_school
      log_event("assignment_created", at: last_closed.sunday, user_id: 9, role: "teacher", school_id: school.id)
      10.times { |index| Orm::AnalyticsWeeklyActive.create!(week_start: last_closed.shift(-4).monday, user_id: 100 + index, role: "student", school_id: school.id) }
      3.times { |index| Orm::AnalyticsWeeklyActive.create!(week_start: last_closed.monday, user_id: 100 + index, role: "student", school_id: school.id) }
      sign_in_as @member

      get team_home_path

      assert_select "#team_home_figures [data-figure=signups] [data-value]", "2"
      assert_select "#team_home_figures [data-figure=teachers] [data-value]", "2"
      assert_select "#team_home_figures [data-figure=at_risk] [data-value]", "1"
      assert_select "#team_home_figures [data-figure=signups]", text: including(tl("show.figures.signups"))
      assert_select "#team_home_figures [data-figure=teachers]", text: including(tl("show.figures.teachers"))
      assert_select "#team_home_figures a[data-figure=at_risk][href='#{team_dashboard_school_health_path}']", text: including(tl("show.figures.at_risk"))
    end
  end

  test "no active teacher yet this week reads as a dash, not 0; no signup today reads 0" do
    travel_to TUESDAY do
      sign_in_as @member

      get team_home_path

      assert_select "#team_home_figures [data-figure=teachers] [data-value]", "—"
      assert_select "#team_home_figures [data-figure=signups] [data-value]", "0"
      assert_select "#team_home_figures [data-figure=at_risk] [data-value]", "0"
    end
  end

  # ---- créer, chercher, le reste ----------------------------------------------------------------------------------------

  test "« Créer »: a new course in the modal, an import, an announcement" do
    sign_in_as @member

    get team_home_path

    assert_select "#team_home_create h2", tl("show.create.title")
    assert_select "#team_home_create a", 3
    assert_select "#team_home_create a[href='#{new_teams_course_path}'][data-turbo-frame=modal]", text: including(tl("show.create.new_course"))
    assert_select "#team_home_create a[href='#{teams_imports_path}']", text: including(tl("show.create.import"))
    assert_select "#team_home_create a[href='#{new_announcement_path}']", text: including(tl("show.create.announcement"))
  end

  test "the search is three links to the existing searches: accounts, schools, course sheets" do
    sign_in_as @member

    get team_home_path

    assert_select "#team_home_search a", 3
    assert_select "#team_home_search a[href='#{teams_account_lookup_path}']", text: including(tl("show.search.accounts"))
    assert_select "#team_home_search a[href='#{schools_path}']", text: including(tl("show.search.schools"))
    assert_select "#team_home_search a[href='#{courses_path}']", text: including(tl("show.search.courses"))
  end

  test "the tools that left the shortcut row stay one tap away, under « Plus d'outils »" do
    sign_in_as @member

    get team_home_path

    assert_select "#team_home_more" do
      assert_select "a[href='#{teams_revision_campaigns_path}']", text: including(tl("show.more.revision_campaigns"))
      assert_select "a[href='#{teams_study_room_reports_path}']", text: including(I18n.t("study_rooms.reports"))
      assert_select "a#team_home_blog_shortcut[href='#{teams_articles_path}']:not([data-turbo-frame])", text: including(tl("show.more.blog"))
      assert_select "a[href='#{new_teams_invitation_path}'][data-turbo-frame=modal]", text: including(tl("show.more.invite"))
    end
  end

  test "BL-08, ADR-0038: the blog is for admin and content, the invitation for admin only" do
    sign_in_as create_team_member(team_role: "content")
    get team_home_path

    assert_select "a#team_home_blog_shortcut"
    assert_select "a[href='#{new_teams_invitation_path}']", 0
    sign_out

    sign_in_as create_team_member(team_role: "field")
    get team_home_path

    assert_response :success
    assert_select "#team_home_blog_shortcut", 0
    assert_select "a[href='#{new_teams_invitation_path}']", 0
    assert_select "#team_home_more a", 2
  end

  test "the home no longer shows the region counts, the recent content, nor the old row of nine shortcuts" do
    seed_referential
    create_course(name: "Génétique et évolution", status: "draft")
    sign_in_as @member

    get team_home_path

    assert_response :success
    assert_select "#team_home_regions", 0
    assert_select "#team_home_activity", 0
    assert_select "#team_home_shortcuts", 0
    assert_select "turbo-frame[loading=lazy][src='#{team_home_path}']", 0
    assert_no_match "Génétique et évolution", response.body
    assert_select "#team_home_referential", 0
    [ drenas_path, levels_path, series_index_path, materials_path, classroom_plan_path ].each do |path|
      assert_select "main#main a[href='#{path}']", 0
    end
  end

  test "the follow-ups card loads lazily for admin and field, not for content" do
    sign_in_as @member
    get team_home_path
    assert_select "turbo-frame#team_home_follow_ups[loading=lazy][src='#{teams_home_follow_up_path}']"
    sign_out

    sign_in_as create_team_member(team_role: "content")
    get team_home_path
    assert_select "turbo-frame#team_home_follow_ups", 0
  end

  test "the greeting names the member and the subtitle the day" do
    travel_to TUESDAY do
      sign_in_as @member

      get team_home_path

      assert_select "h1", text: including(tl("show.greeting", name: "Aya"))
      assert_select "main#main header p, main#main p", text: including("Mardi 8 décembre")
    end
  end

  test "the page reads at most 22 queries" do
    travel_to TUESDAY do
      3.times { create_join_request }
      deletion_request(Date.current - 2)
      report
      learners(5, on: Date.new(2026, 12, 8))
      sign_in_as @member
      count = 0
      counter = ->(*, payload) { count += 1 unless payload[:name] == "SCHEMA" || payload[:cached] || payload[:sql].match?(/\A\s*(BEGIN|COMMIT|SAVEPOINT|RELEASE)/) }

      ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { get team_home_path }

      assert_response :success
      assert_operator count, :<=, 22, "#{count} requêtes"
    end
  end

  test "ID-21 (UDR-0070 §3.5): 6 removed directions of two schools: the 5 most recent, each leading to its school, then « Et 1 autre »" do
    travel_to Time.zone.local(2026, 10, 4, 10) do
      bouake = create_school(name: "Lycée Moderne de Bouaké")
      korhogo = create_school(name: "Collège de Korhogo")
      removed = 6.times.map do |index|
        create_school_admin(school: index.even? ? bouake : korhogo, first_name: "Direction#{index}", last_name: "Koné",
                            archived_at: (index + 1).days.ago)
      end
      deletion_request(Date.current - 3)
      sign_in_as @member

      get team_home_path

      assert_select "#team_home_archived_staff" do
        assert_select "h2", tl("archived_staff.title")
        assert_select "*", text: tl("archived_staff.subtitle")
        assert_select "li", 5
        assert_select "li a[href='#{school_path(bouake.public_id)}']",
                      text: tl("archived_staff.line.female", name: "Direction0 Koné", school: "Lycée Moderne de Bouaké", date: "3 octobre 2026")
        assert_select "li a[href='#{school_path(korhogo.public_id)}']", text: /Direction1 Koné · Collège de Korhogo/
        assert_select "li", text: /#{removed.last.first_name}/, count: 0
        assert_select "p#team_home_archived_staff_more", tl("archived_staff.more", count: 1)
      end
      assert_operator response.body.index("team_home_inbox"), :<, response.body.index("team_home_archived_staff")
    end
  end

  test "ID-21: a field member sees the removed directions; a content member does not; without any, no card" do
    create_school_admin(archived_at: 1.day.ago)

    sign_in_as create_team_member(team_role: "field")
    get team_home_path
    assert_select "#team_home_archived_staff li", 1
    assert_select "#team_home_archived_staff_more", 0
    sign_out

    sign_in_as create_team_member(team_role: "content")
    get team_home_path
    assert_response :success
    assert_select "#team_home_archived_staff", 0
    sign_out

    Orm::SchoolStaff.update_all(archived_at: nil, archived_by_id: nil)
    sign_in_as @member
    get team_home_path
    assert_select "#team_home_archived_staff", 0
  end

  # suites-inscription-direction (1) : la carte « Directions retirées » accorde « retiré » au genre de la personne.
  test "the removed directions card says « retirée » for a woman, « retiré » for a man" do
    school = create_school(name: "Lycée Moderne de Bouaké")
    create_school_admin(school:, first_name: "Aya", last_name: "Koné", gender: "female", archived_at: 1.day.ago)
    create_school_admin(school:, first_name: "Kofi", last_name: "Yao", gender: "male", archived_at: 2.days.ago)
    sign_in_as create_team_member(team_role: "field")

    get team_home_path

    assert_select "#team_home_archived_staff", text: /Aya Koné · Lycée Moderne de Bouaké · retirée le /
    assert_select "#team_home_archived_staff", text: /Kofi Yao · Lycée Moderne de Bouaké · retiré le /
  end
end
