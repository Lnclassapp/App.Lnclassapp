require "application_system_test_case"

# CA-D1, CA-D8 (mvp-teacher-student, Lot D, amendé par UDR-0173 écrans minimalistes style Wave, puis Lot J : « Ton prochain exercice »), at 390 px: the one
# system test of the student home. The band (class label, streak) replaces the header, the next-step card straddles the junction with its one button,
# the grid has four columns, the history arrives in its frame. The QR left for « Ma classe » (student_classroom_test.rb). The states of
# the card, the order of the exercises and the rest are proved in the query, controller and integration tests
# (test/infrastructure/queries/classroom/student_home_query_test.rb, test/controllers/classroom/student_homes_controller_test.rb,
# test/integration/identity/student_header_test.rb). The computer (CA-D10, Lot O1) has its own short test at 1440 px.
class Classroom::StudentHomeTest < ApplicationSystemTestCase
  DESKTOP_VIEWPORT = [ 1280, 900 ].freeze
  WIDE_VIEWPORT = [ 1440, 1000 ].freeze

  setup do
    @classroom = create_classroom(name: "Tle D 1", school: create_school(name: "Lycée Classique", sigle: "LCA"))
    @student = create_student(classroom: @classroom, first_name: "Aya")
    course = create_course(material: create_material(name: "SVT", category: "science"), level: @classroom.level)
    essential = create_essential(course:)
    @late = create_exercise(essential:, title: "La méiose")
    create_assignment(classroom: @classroom, assignable: @late, assigned_at: 4.days.ago, due_on: Date.current - 2)
    create_assignment(classroom: @classroom, assignable: create_exercise(essential:, title: "La mitose"),
                      assigned_at: 1.hour.ago, due_on: Date.current + 3)
    done = create_exercise(essential:, title: "Les gamètes")
    create_assignment(classroom: @classroom, assignable: done, assigned_at: 1.hour.ago)
    create_exercise_session(student: @student, exercise: done, status: "completed", score_percent: 80)
    # cartes-activation : pendant la période gratuite, le bandeau des jours gratuits passe avant la carte ; l'élève abonné n'en a pas.
    subscribe_student(@student)
    sign_in_as @student
  end

  def tl(key, **) = I18n.t("classroom.student_homes.#{key}", **)

  test "on a phone: the band, the card on the junction at 159 px with its one button, the grid of four, À faire, the history; no sideways scroll; nothing broken on a computer" do
    with_mobile_viewport do
      visit student_home_path

      # Band and header: the blue band is there, the sticky header is not (the band carries the avatar and the help icon).
      assert_selector "header.student-band a[aria-label]", visible: :visible
      assert_no_selector "header.student-band a", text: I18n.t("shared.navigation.home_band.help")
      assert_no_selector "header.sticky", visible: :visible
      assert_equal 187, find("header.student-band").rect.height.round

      # Lot J : le libellé de la classe et la série de la semaine sont dans le bandeau (un exercice terminé aujourd'hui : « 1 jour »).
      assert_selector "header.student-band a#student_band_class", text: "Tle D 1 · LCA"
      assert_selector "header.student-band #student_week[role=img]", text: tl("week.text", count: 1)
      assert_operator find("#student_week").rect.y + find("#student_week").rect.height, :<=, find("#student_next_step").rect.y, "la série ne passe pas sous la carte"
      assert_operator find("#student_band_class").rect.height, :>=, 24

      # UDR-0173 §3 : le blanc commence à 159 px, la carte du prochain exercice chevauche la jonction ; ni QR ni « Entrer en classe ».
      assert_equal 159, first("#student_home > div").rect.y.round
      card = find("#student_next_step")
      assert_operator card.rect.y, :<, 159
      assert_operator card.rect.y + card.rect.height, :>, 159
      assert_selector "#student_next_step h2", text: "La méiose"
      assert_equal 1, all("#student_home .ui-button-primary").size
      assert_no_selector "#student_school_qr_button"
      assert_no_selector "#student_invite_cell"

      # The grid: four columns, a dot on the subject that is late (CA-D8), no « Inviter » tile.
      assert_selector "nav#student_subjects a#subject_svt .bg-warning-dot", visible: :all
      assert_no_selector "nav#student_subjects a#subject_invite"
      columns = page.evaluate_script("getComputedStyle(document.querySelector('#student_subjects ul')).gridTemplateColumns.split(' ').length")
      assert_equal 4, columns

      # « À faire » : l'exercice de la carte en est sorti, il reste l'autre devoir, l'échéance à droite.
      within("#student_to_do") { assert_selector "li", count: 1, text: "La mitose" }

      # The history arrives in its lazy frame.
      scroll_to find("#student_home_recent_activity")
      within("#student_history") { assert_selector "li", text: "Les gamètes" }
      assert_equal page.evaluate_script("document.documentElement.clientWidth"),
                   page.evaluate_script("document.documentElement.scrollWidth"), "la page défile en largeur"

      # La bannière d'invitation se masque sur l'appareil.
      find("#student_invite_banner button[data-action='dismissible#hide']").click
      assert_no_selector "#student_invite_banner"
      visit student_home_path
      assert_no_selector "#student_invite_banner"
    end

    with_mobile_viewport(DESKTOP_VIEWPORT) do
      visit student_home_path

      assert_selector "header.sticky", visible: :visible
      assert_no_selector "header.student-band", visible: :visible
      assert_selector "#student_head a#student_head_class", text: "Tle D 1 · LCA"
      assert_selector "#student_head #student_head_week", text: tl("week.text", count: 1)
      assert_equal page.evaluate_script("document.documentElement.clientWidth"),
                   page.evaluate_script("document.documentElement.scrollWidth"), "la page défile en largeur"
    end
  end

  # CA-D10 (Lot O1): the page is only measured; the markup rules are in test/controllers/classroom/student_homes_controller_test.rb.
  test "on a computer (1440 px): 720 px beside the sidebar, no band, eight subjects on a line, two announcements, mist page" do
    create_message(author: create_team_member(second_factor: false), title: "Rentrée", audience: "all", published_at: 1.hour.ago)
    create_message(author: create_school_admin(school: @classroom.school, gender: "female", last_name: "Kamaté"), title: "Parents",
                   school: @classroom.school, published_at: 2.hours.ago)

    with_mobile_viewport(WIDE_VIEWPORT) do
      visit student_home_path

      assert_selector "header.sticky", visible: :visible
      assert_no_selector "header.student-band", visible: :visible
      assert_selector "aside nav:not(#sidebar_secondary) a", count: 3

      assert_operator find("#student_home").rect.width, :<=, 720
      assert_operator find("#student_home").rect.x, :>=, find("aside").rect.width
      tops = %w[#student_head #student_next_step #student_subjects #student_home_announcements #student_to_do].map { find(it).rect.y }
      assert_equal tops.sort, tops, "les sections s'empilent dans l'ordre"
      assert_equal 8, page.evaluate_script("getComputedStyle(document.querySelector('#student_subjects ul')).gridTemplateColumns.split(' ').length")
      assert_selector "#student_subjects h2.sr-only", text: I18n.t("classroom.student_homes.subjects.label"), visible: :all

      track = find("#student_home_announcements ul")
      cards = all("#student_home_announcements li").map { it.rect }
      assert_equal 2, cards.count { it.x + it.width <= track.rect.x + track.rect.width + 1 }, "deux annonces visibles"
      assert_equal "rgb(244, 248, 251)", page.evaluate_script("getComputedStyle(document.querySelector('body > div.fixed.bg-mist')).backgroundColor")
      assert_equal "rgb(255, 255, 255)", page.evaluate_script("getComputedStyle(document.querySelector('#student_next_step')).backgroundColor")
      assert_equal page.evaluate_script("document.documentElement.clientWidth"),
                   page.evaluate_script("document.documentElement.scrollWidth"), "la page défile en largeur"
    end
  end
end
