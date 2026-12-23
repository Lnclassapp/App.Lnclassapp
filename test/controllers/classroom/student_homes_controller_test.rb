require "test_helper"

# CL-23, TR-04, AS-36, TR-02 (UDR-0010, UDR accueil élève): the student home. The old feed raised NameError as soon as the student had a
# classroom, and a student without a classroom bounced between / and /students forever. Mvp-teacher-student, Lot D: the band, the
# next-step card and its six states, the grid of seven, the announcements, the history. Pilotage produit, Lot J: the card « Ton
# prochain exercice » is first (StudentHomesNextStepTest carries its states); the QR and « Inviter » are in « Ma classe ».
class Classroom::StudentHomesControllerTest < ActionDispatch::IntegrationTest
  setup do
    @classroom = create_classroom(name: "Tle D 1", school: create_school(name: "Lycée Classique"),
                                  level: create_level(name: "Tle"))
    @student = create_student(classroom: @classroom, first_name: "Aya", last_name: "Kouassi")
    # UDR-0013, amendement du 2026-10-01 : la classe de l'élève est du niveau du cours.
    @course = create_course(name: "Génétique", material: create_material(name: "SVT", category: "science"), level: @classroom.level)
    @essential = create_essential(course: @course, name: "La méiose")
  end

  # ComponentsHelper::BUTTON_VARIANTS, as CSS classes.
  PRIMARY = "ui-button-primary".freeze
  SECONDARY = "ui-button-secondary".freeze

  def tl(key, **) = I18n.t("classroom.student_homes.#{key}", **)
  def including(text) = /#{Regexp.escape(text)}/

  # ADR-0072 §4.1: each exercise is assigned on its own; assigned at the same instant, they follow their order in the sheet.
  def assign_together(*exercises, at: 1.hour.ago)
    exercises.each { create_assignment(classroom: @classroom, assignable: it, assigned_at: at) }
  end


  # UDR-0058 §3.3 (R4) : l'aide « Badges » / « Maîtrise » a quitté l'accueil ; la page de l'exercice les explique.
  test "FU-02 : l'accueil élève s'appelle « Accueil · Élève · Lnclass », sans aide affichée en permanence" do
    create_session(student: @student, exercise: create_exercise(essential: @essential), status: "completed", score_percent: 80)
    sign_in_as @student

    get student_home_path

    assert_select "title", "Accueil · Élève · Lnclass"
    assert_select "#student_home_help", 0
  end

  CARD = "section#student_next_step".freeze

  def assign_exercise(title, due_on: nil, assigned_at: 3.days.ago, **)
    exercise = create_exercise(essential: @essential, title:)
    create_assignment(classroom: @classroom, assignable: exercise, assigned_at:, due_on:, **)
    exercise
  end

  # One answer given (the copy is treated, it has a medal); blank: a copy without any answer, which has none.
  def complete(exercise, score: 80, blank: false)
    create_exercise_session(student: @student, exercise:, status: "completed", score_percent: score)
      .tap { create_attempt(session: it) unless blank }
  end

  def card_buttons = css_select("#{CARD} .ui-button-primary, #{CARD} .ui-button-secondary")

  # Amendement eleve-sans-prof (porteur, 2026-11-12) : « À faire » revient entre les annonces et l'historique.
  test "CA-D1: the band, the next-step card, the grid, the announcements, « À faire », the history frame, the invitation in this order; no bottom bar, no « Paiement »" do
    assign_exercise("Méiose, les étapes", due_on: Date.current + 2)
    assign_exercise("Mitose", due_on: Date.current + 3)
    create_message(author: create_team_member(second_factor: false), title: "Rentrée", published_at: 1.hour.ago, audience: "all")
    # Activation-eleve : un élève activé (une copie réussie) lit « Ton prochain exercice », pas « Ton premier exercice ».
    complete(create_exercise(essential: @essential), score: 80)
    sign_in_as @student

    get student_home_path

    assert_response :success
    assert_select "h1.sr-only", text: tl("show.page_title")
    order = %w[student_next_step student_subjects student_home_announcements student_to_do student_home_recent_activity student_invite_banner]
    assert_equal order, css_select("#student_home [id]").map { it["id"] } & order
    # The band is the shell's, above the column: 187 px, the help as an icon alone; the white starts 28 px above its bottom.
    assert_select "main > div.lg\\:hidden > header.student-band.bg-brand.text-on-brand.min-h-wave-band"
    assert_select "header.student-band a[href=?][aria-label=?]", help_path, "Besoin d'aide ?"
    assert_equal "", css_select("header.student-band a[href='#{help_path}']").text.strip
    assert_select "#student_home > div.-mt-wave-lap.rounded-t-wave.bg-white"
    assert_select "header.sticky.max-lg\\:hidden"
    assert_select "[class*='fixed bottom-0'], nav.fixed", 0
    assert_no_match(/À faire ensuite|Paiement|Exercice du jour/, response.body)
    assert_no_match "Bonjour", css_select("#main").text
    # Une porte par action : la carte porte l'exercice le plus proche, « À faire » les autres.
    assert_select "#{CARD} h2", text: "Méiose, les étapes"
    assert_select "#student_to_do li", 1
  end

  test "the invitation banner is the only « Inviter »: WhatsApp in a new tab, a cross that hides it on this device" do
    sign_in_as @student

    get student_home_path

    assert_select "section#student_invite_banner[data-controller=dismissible][data-dismissible-key-value=student-invite-teacher]" do
      assert_select "h2", text: tl("invite_teacher.prompt")
      assert_select "a[target=_blank][rel~=noopener][href^='https://wa.me/?text=']", text: tl("invite_teacher.banner_action")
      assert_select "button[data-action='dismissible#hide'][aria-label=?]", tl("invite_teacher.banner_dismiss")
    end
    # Le partage du QR de l'établissement (UDR accueil-eleve-qr-agrandi) n'invite pas l'enseignant : il est hors du compte.
    assert_select "#student_home a[href^='https://wa.me/']:not(#student_school_qr_whatsapp)", 1
  end

  test "the page of another role keeps its header on every size: only the pages with a band hide it under lg" do
    sign_in_as @student

    get courses_path

    assert_select "header.sticky"
    assert_select "header.sticky.max-lg\\:hidden", 0
  end

  # CA-D10 (Lot O1): the wide page is the same markup with lg rules; nothing changes under lg.
  test "CA-D10: on a computer the column is 720 px at most, « Mes matières » is titled for screen readers and has eight columns, the announcements show two cards" do
    create_message(author: create_team_member(second_factor: false), title: "Rentrée", published_at: 1.hour.ago, audience: "all")
    sign_in_as @student

    get student_home_path

    assert_select "#student_home.lg\\:max-w-180.lg\\:mx-auto.lg\\:w-full"
    assert_select "nav#student_subjects" do
      assert_select "h2", text: tl("subjects.label")
      assert_select "ul.grid-cols-4.lg\\:grid-cols-8"
    end
    assert_select "section#student_home_announcements.bg-mist.lg\\:bg-transparent"
    # Retouche accueil-eleve-annonces-wave : 8 px de marge, la carte suivante dépasse ; image de 96 px ; libellés alignés sur les lignes.
    assert_select "section#student_home_announcements ul.px-2.scroll-pl-2"
    assert_select "section#student_home_announcements article .w-28 svg.size-24, section#student_home_announcements article .w-28 img.size-24"
    # Retouche accueil-eleve-matieres-annonces : titre « Mes matières » pour les seuls lecteurs d'écran ; libellés noirs en 600 ;
    # annonce aux coins rounded-ln, plus haute, sans signature ni points.
    assert_select "nav#student_subjects h2.sr-only", text: tl("subjects.label")
    assert_select "nav#student_subjects a#subject_svt.font-semibold.text-ink"
    assert_select "section#student_home_announcements article.rounded-ln.min-h-40" do
      assert_select "p.text-xs.font-medium", false
    end
    assert_select "section#student_home_announcements [data-communication--carousel-target=pager]", false
    # The mist background and the sidebar are the shell's, for every student page; carte-profil-eleve (UDR-0132 §3.1, amended):
    # the profile card opens the sidebar, as the teacher's.
    assert_select "body > div.fixed.hidden.lg\\:block.bg-mist[aria-hidden=true]"
    assert_select "aside > div.rounded-card p.font-medium", 1
    assert_select "aside > nav[aria-label] a", 3
  end

  test "CA-D10: the other roles keep their page and their sidebar: no mist backdrop, the profile card stays" do
    teacher = create_teacher(school: @classroom.school, material: @course.material, classrooms: [ @classroom ])
    sign_in_as teacher

    get teacher_home_path

    assert_select "div.bg-mist.fixed", 0
    assert_select "aside > div.rounded-card p.font-medium"
  end


  test "CA-D1, CA-K3: the grid has no « Inviter » tile at all; no « Paiement » ; no « abonnement » once subscribed (cartes-activation: the notice is for the free period)" do
    %w[Mathématiques Physique-Chimie Français Histoire-Géographie Philosophie EDHC].each do |name|
      create_course(material: create_material(name:, category: "literature"), level: @classroom.level)
    end
    subscribe_student(@student)
    sign_in_as @student

    get student_home_path

    assert_select "nav#student_subjects ul.lg\\:grid-cols-8 > li", 8
    assert_select "nav#student_subjects a[id^=subject_]", 7
    assert_select "#subject_invite", 0
    assert_no_match(/paiement|abonnement/i, css_select("#main").text)
  end

  test "CA-D7: no classroom: « Choisis ta classe », the code field, « Rejoindre », « Je n'ai pas de code »; grid, announcements, history hidden" do
    sign_in_as create_student(classroom: create_classroom(status: "archived"))

    get student_home_path

    assert_response :success
    assert_select "section#student_choose_class" do
      assert_select "#student_choose_class_title", text: tl("no_classroom.title")
      assert_select "form#student-home-code-form[action=?][method=post]", student_classroom_choices_path do
        assert_select "input[name='student_classroom_choice[join_code]'][maxlength='6'][required]"
        assert_select "button[type=submit]", text: tl("no_classroom.submit")
      end
      assert_select "a#student_choose_class_no_code[href=?]", new_student_classroom_choice_path, text: tl("no_classroom.no_code")
      assert_select "a[href=?]", student_classroom_path, 0
    end
    # Sa classe archivée est d'un niveau sans cours publié : rien sous la carte (eleve-sans-prof CA-3).
    assert_select "#student_subjects, #student_history, #student_home_announcements, turbo-frame#student_home_recent_activity, #student_invite_banner", 0
    assert_select "header.sticky.max-lg\\:hidden"
  end

  test "CA-D7: the archive is offered beside the code to a student who has one, to no one else" do
    sign_in_as create_student(classroom: create_classroom(status: "archived"))
    get student_home_path
    assert_select "#student_choose_class a[href=?]", student_archive_path, text: tl("no_classroom.archive")

    sign_out
    sign_in_as create_student
    get student_home_path
    assert_select "#student_choose_class"
    assert_select "#student_choose_class a[href=?]", student_archive_path, 0
  end

  test "CA-D8: the subject of a late exercise carries the amber dot and the words, the others none" do
    create_course(material: create_material(name: "Mathématiques"), level: @classroom.level)
    assign_exercise("Méiose, en retard", due_on: Date.current - 2, assigned_at: 4.days.ago)
    sign_in_as @student

    get student_home_path

    assert_select "a#subject_svt span.bg-warning-dot[aria-hidden=true]", 1
    assert_select "a#subject_svt .sr-only", text: tl("subjects.late")
    assert_select "a#subject_mathematiques span.bg-warning-dot", 0
    assert_select "a#subject_mathematiques .sr-only", text: "Mathématiques"
  end

  test "a late exercise already done brings no dot" do
    done = assign_exercise("Fait en retard", due_on: Date.current - 2, assigned_at: 4.days.ago)
    complete(done)
    sign_in_as @student

    get student_home_path

    assert_select "a#subject_svt span.bg-warning-dot", 0
  end

  test "the grid: Philosophie is shown « Philo », its full name left to screen readers" do
    create_course(material: create_material(name: "Philosophie", category: "literature"), level: @classroom.level)
    sign_in_as @student

    get student_home_path

    assert_select "a#subject_philosophie span[aria-hidden=true]", text: "Philo"
    assert_select "a#subject_philosophie .sr-only", text: "Philosophie"
  end

  test "the grid: a round per subject of the student's level, in the charter order, the short names (full name for screen readers), no « Inviter »" do
    create_course(material: create_material(name: "Physique-Chimie"), level: @classroom.level)
    create_course(material: create_material(name: "Histoire-Géographie", category: "literature"), level: @classroom.level)
    maths = create_material(name: "Mathématiques")
    create_course(material: maths, level: @classroom.level)
    create_course(material: create_material(name: "Français", category: "literature"), level: create_level)
    create_course(material: create_material(name: "Philosophie", category: "literature"), level: @classroom.level, status: "draft")
    sign_in_as @student

    get student_home_path

    ids = css_select("#student_subjects a[id^=subject_]").map { it["id"] }
    assert_equal %w[subject_histoire-geographie subject_mathematiques subject_physique-chimie subject_svt], ids.sort
    assert_select "nav#student_subjects[aria-labelledby=student_subjects_title]" do
      assert_select "h2#student_subjects_title", text: tl("subjects.label")
      assert_select "ul.grid-cols-4"
      assert_select "a#subject_physique-chimie[href=?]", courses_path(material: "physique-chimie"), text: "PC Physique-Chimie"
      assert_select "a#subject_physique-chimie span[aria-hidden=true]", text: "PC"
      assert_select "a#subject_physique-chimie .sr-only", text: "Physique-Chimie"
      assert_select "a#subject_histoire-geographie span[aria-hidden=true]", text: "HG"
      assert_select "a#subject_mathematiques span[aria-hidden=true]", text: "Maths"
      assert_select "a#subject_svt", text: "SVT"
      assert_select "a#subject_svt .bg-tint-green.size-14 img[src*='subjects/svt']"
    end
    assert_no_match(/subject_francais|subject_philosophie|Paiement/, response.body)
  end

  test "no published course at the student's level: no round, only the empty sentence, no « Inviter » tile" do
    sign_in_as create_student(classroom: create_classroom(level: create_level))

    get student_home_path

    assert_select "nav#student_subjects a[id^=subject_]", 0
    assert_select "nav#student_subjects a#subject_invite", 0
    assert_select "nav#student_subjects", text: including(tl("subjects.empty"))
  end

  test "the sheets to review are no longer listed on the home (Ma classe carries them)" do
    complete(assign_exercise("Fait", due_on: Date.current + 1))
    create_gap(student: @student, essential: @essential)
    sign_in_as @student

    get student_home_path

    assert_select "#student_home_gaps, #student_home_exercises, #student_home_daily", 0
    # Une seule porte : la fiche à revoir la plus ancienne, dans la carte (état « à revoir »), nulle part ailleurs.
    assert_select "#student_home a[href*='#notion-']", 1
    assert_select "#student_next_step[data-state=review] a[href*='#notion-']", 1
  end

  test "the history is a lazy frame without a title of its own; its frame alone lists the last sessions by day, a note and the way to Mon historique" do
    exercise = create_exercise(essential: @essential, title: "Méiose")
    session = complete(exercise, score: 90)
    sign_in_as @student

    get student_home_path

    assert_select "turbo-frame#student_home_recent_activity[loading=lazy][src='#{student_home_path}']"
    assert_select "section#student_history", 0

    get student_home_path, headers: { "Turbo-Frame" => "student_home_recent_activity" }

    assert_response :success
    assert_select "turbo-frame#student_home_recent_activity[target=_top]" do
      assert_select "section#student_history h2", text: tl("history.title")
      assert_select "h3", text: tl("history.today")
      assert_select "a[href='#{exercise_session_result_path(session.public_id)}']", text: including("Méiose")
      assert_select "a[href='#{exercise_session_result_path(session.public_id)}'] img[src*='subjects/svt'][alt='']", 1
      assert_select "[data-medal]", text: including("Or")
      assert_select "[data-medal] [data-grade]", "18/20"
      assert_select "*", text: /%/, count: 0
      assert_select "a#student_history_more", 0
    end
  end

  test "J: the history frame of a student without an active class still lists the sessions (no card to exclude)" do
    exercise = create_exercise(essential: @essential, title: "Méiose")
    session = complete(exercise, score: 90)
    Orm::ClassroomStudent.where(student_id: @student.id).update_all(left_at: Time.current)
    sign_in_as @student

    get student_home_path, headers: { "Turbo-Frame" => "student_home_recent_activity" }

    assert_response :success
    assert_select "a[href='#{exercise_session_result_path(session.public_id)}']", text: including("Méiose")
  end

  test "the history shows 3 lines by day, then « Voir plus » to Mon historique; yesterday has its own title" do
    travel_to Time.zone.now.change(hour: 12) # les heures de copie ne passent pas minuit, quelle que soit l'heure du test
    exercise = create_exercise(essential: @essential, title: "Méiose")
    3.times { |index| create_exercise_session(student: @student, exercise:, status: "completed", score_percent: 90, completed_at: (index + 1).hours.ago) }
    create_exercise_session(student: @student, exercise:, status: "completed", score_percent: 90, completed_at: 1.day.ago - 1.hour)
    sign_in_as @student

    get student_home_path, headers: { "Turbo-Frame" => "student_home_recent_activity" }

    assert_select "turbo-frame#student_home_recent_activity" do
      assert_select "li", 3
      assert_select "h3", text: tl("history.today")
      assert_select "h3", text: tl("history.yesterday"), count: 0
      assert_select "a#student_history_more[href=?]", student_archive_path, text: "Voir plus (1)"
    end
  end

  # Activation-eleve, CA-12 : « Refaire » sur toute copie terminée, plus seulement sous l'Argent (hors pause, ADR-0115).
  test "the history shows a grade and a medal per line, never red; « Refaire » starts the exercise again, whatever the medal" do
    exercise = create_exercise(essential: @essential, title: "Méiose")
    # Les trois dernières copies ne tiennent pas dans 30 minutes : pas de pause, le bouton reste.
    [ 70, 65, 20, 68 ].zip([ 1, 2, 40, 50 ]).each { |score, minutes| complete(exercise, score:).update!(completed_at: minutes.minutes.ago) }
    sign_in_as @student

    get student_home_path, headers: { "Turbo-Frame" => "student_home_recent_activity" }

    medals = css_select("turbo-frame#student_home_recent_activity li [data-medal]")
    assert_equal [ "14/20 Argent Médaille Argent", "13/20 Bronze Médaille Bronze", "4/20 Bronze Médaille Bronze" ], medals.map { it.text.squish }
    assert_select "turbo-frame#student_home_recent_activity", text: /%/, count: 0
    assert_select "turbo-frame#student_home_recent_activity [class*=error], turbo-frame#student_home_recent_activity [class*=bg-warning]", 0
    assert_select "turbo-frame#student_home_recent_activity form[action=?] button.ui-button-secondary", exercise_sessions_path(exercise.public_id),
                  text: tl("history.redo"), count: 3
  end

  # ADR médailles lues à la clôture : une copie vide n'a pas de médaille ; l'historique le dit, « Pas encore », comme le résultat.
  test "the history: a blank copy shows « Pas encore », never Bronze" do
    complete(create_exercise(essential: @essential, title: "Méiose"), score: 0, blank: true)
    sign_in_as @student

    get student_home_path, headers: { "Turbo-Frame" => "student_home_recent_activity" }

    assert_equal [ "Pas encore" ], css_select("turbo-frame#student_home_recent_activity li [data-medal]").map { it.text.squish }
  end

  test "pause: 3 copies rendered within 30 minutes hide « Refaire » for that exercise only, and it returns once the pause is over" do
    paused = create_exercise(essential: @essential, title: "Pause test")
    other = create_exercise(essential: @essential, title: "Hors pause")
    [ 3, 2, 1 ].each { |minutes| complete(paused, score: 20).update!(completed_at: minutes.minutes.ago) }
    complete(other, score: 20).update!(completed_at: 30.seconds.ago)
    sign_in_as @student

    get student_home_path, headers: { "Turbo-Frame" => "student_home_recent_activity" }

    assert_select "turbo-frame#student_home_recent_activity form[action=?]", exercise_sessions_path(paused.public_id), 0
    assert_select "turbo-frame#student_home_recent_activity form[action=?] button", exercise_sessions_path(other.public_id), text: tl("history.redo"), count: 1
    assert_select "turbo-frame#student_home_recent_activity a[href=?]", exercise_session_result_path(Orm::ExerciseSession.where(exercise_id: paused.id).order(completed_at: :desc).first.public_id), minimum: 1

    travel_to 31.minutes.from_now do
      get student_home_path, headers: { "Turbo-Frame" => "student_home_recent_activity" }

      assert_select "turbo-frame#student_home_recent_activity form[action=?]", exercise_sessions_path(paused.public_id), minimum: 1
    end
  end

  test "pause: the history reads the recent copies of every exercise in one query" do
    exercises = Array.new(3) { |i| create_exercise(essential: @essential, title: "Ex #{i}") }
    exercises.each { |exercise| complete(exercise, score: 20).update!(completed_at: 1.minute.ago) }
    sign_in_as @student
    sql = []
    counter = ->(*, payload) { sql << payload[:sql] if payload[:sql].match?(/"exercise_sessions"/) && payload[:sql].match?(/ROW_NUMBER|completed_at/) && payload[:name] != "SCHEMA" }

    ActiveSupport::Notifications.subscribed(counter, "sql.active_record") do
      get student_home_path, headers: { "Turbo-Frame" => "student_home_recent_activity" }
    end

    assert_equal 1, sql.count { it.include?("ROW_NUMBER") }
  end

  test "no completed session: the history frame renders nothing, no title, no sentence, no « Voir plus »" do
    sign_in_as @student

    get student_home_path, headers: { "Turbo-Frame" => "student_home_recent_activity" }

    assert_select "turbo-frame#student_home_recent_activity", 1
    assert_select "turbo-frame#student_home_recent_activity h2, turbo-frame#student_home_recent_activity a, turbo-frame#student_home_recent_activity button", 0
    assert_equal "", css_select("turbo-frame#student_home_recent_activity").text.strip
  end

  test "the card has a title, and its section is named by it; the class card of the old home is gone" do
    assign_exercise("Méiose, les étapes", due_on: Date.current + 2)
    sign_in_as @student

    get student_home_path

    assert_select "section#student_next_step[aria-labelledby=student_next_step_title]"
    assert_select "#student_next_step_title", text: "Méiose, les étapes"
    assert_select "#student_class_card, #student_class_title, #student_class_enter", 0
  end

  test "the home reads classroom, then the page: nothing of the classmates and no code of the classroom" do
    create_student(classroom: @classroom, first_name: "Koffi", last_name: "Yapo")
    sign_in_as @student

    get student_home_path

    assert_response :success
    assert_no_match "Yapo", response.body
    assert_no_match "Koffi", response.body
    assert_no_match(/Code de la classe/, response.body)
  end

  # ADR-0076 §4.1 (CA-8): the home is personal; the browser keeps it private, no shared cache ever does.
  test "ADR-0076 — the home is never public in a cache" do
    sign_in_as @student

    get student_home_path

    assert_match(/private|no-store/, response.headers["Cache-Control"])
    assert_no_match(/public/, response.headers["Cache-Control"])
  end

  # IL-14, IL-17 (UDR-0081 §3.5): the home of a student without an active classroom (archived, or removed) answers, and
  # offers « Choisis ta classe » in place of the classroom card. A removal under 7 days old says why, once.
  REMOVED = "Tu ne fais plus partie de cette classe. Choisis ta classe.".freeze

  def remove(student, classroom, at:)
    Orm::ClassroomStudent.where(student:, classroom:).update_all(left_at: at, removed_at: at, removed_by_id: create_teacher.id)
  end

  def assert_choose_your_classroom
    assert_response :success
    assert_select "h1.sr-only", text: tl("show.page_title")
    assert_select "#student_choose_class", text: including(tl("no_classroom.title")) do
      assert_select "a[href='#{new_student_classroom_choice_path}']", text: tl("no_classroom.no_code")
    end
    assert_equal [ "Choisis ta classe", "Je n'ai pas de code" ], [ tl("no_classroom.title"), tl("no_classroom.no_code") ]
    assert_select "#student_history, turbo-frame#student_home_recent_activity", 0
  end

  # Chantier eleve-sans-prof, PRD CA-1 à CA-3 : sans classe active, les matières et l'exercice du jour de son dernier niveau.
  test "eleve-sans-prof CA-1: removed from a class, the grid of its last level and « Choisis ta classe », no exercise of the day" do
    create_exercise(essential: @essential, title: "La méiose en bref")
    remove(@student, @classroom, at: 10.days.ago)
    sign_in_as @student

    get student_home_path

    assert_choose_your_classroom
    assert_select "nav#student_subjects a#subject_svt[href=?]", courses_path(material: "svt"), text: "SVT"
    assert_select "#subject_invite, #student_next_step_daily_block", 0
    assert_select "#student_choose_class button.ui-button-primary[type=submit]", text: tl("no_classroom.submit")
    assert_no_match "La méiose en bref", response.body
  end

  test "eleve-sans-prof CA-2: the subject of the last level opens; another level stays closed" do
    daily = create_exercise(essential: @essential, title: "La méiose en bref")
    other = create_course(name: "Fractions", material: create_material(name: "Mathématiques"), level: create_level(name: "6e"))
    remove(@student, @classroom, at: 10.days.ago)
    sign_in_as @student

    get courses_path(material: "svt")
    assert_select "a[href=?]", course_path(@course.slug)
    get course_path(@course.slug)
    assert_response :success
    get course_path(other.slug)
    assert_response :not_found
    post exercise_sessions_path(daily.public_id)
    assert_response :redirect
    assert_equal 1, Orm::ExerciseSession.where(student: @student).count
  end

  test "À faire: the open assigned exercises by due date, 3 shown then « Voir plus (n) », the due text on the right; the finished one is not listed" do
    now = 1.hour.ago
    exercises = [ [ "Un", 1 ], [ "Deux", 2 ], [ "Trois", 3 ], [ "Quatre", 4 ], [ "Cinq", 5 ] ].map do |title, days|
      assign_exercise(title, due_on: Date.current + days, assigned_at: now)
    end
    complete(assign_exercise("Fait", due_on: Date.current + 1, assigned_at: now))
    sign_in_as @student

    get student_home_path

    assert_select "section#student_to_do h2.px-4", text: tl("to_do.title")
    # Porteur, 2026-11-24 : plus de compte « répondu/total » sur les lignes de « À faire ».
    assert_select "#student_to_do li", text: %r{\d+\s*/\s*\d+}, count: 0
    # Lot J : l'exercice le plus proche (« Un ») est dans la carte, « À faire » liste les autres.
    assert_select "#student_next_step h2", text: "Un"
    assert_equal %w[Deux Trois Quatre Cinq], css_select("#student_to_do li a span.text-brand-strong.font-semibold.leading-snug").map { it.text.strip }
    assert_select "#student_to_do li:not([hidden])", 3
    assert_select "#student_to_do li[hidden]", 1
    assert_select "#student_to_do button[data-reveal-target=button]", text: "Voir plus (1)"
    assert_select "#student_to_do a[href=?]", exercise_path(exercises.second.public_id), text: including("À rendre")
  end

  test "À faire: without any open exercise the section, its title included, is absent" do
    complete(assign_exercise("Fait", due_on: Date.current + 1))
    sign_in_as @student

    get student_home_path

    assert_select "#student_to_do, h2", text: tl("to_do.title"), count: 0
    assert_no_match(/Rien d'autre à faire/, response.body)
  end

  test "eleve-sans-prof CA-6: without a classroom, the announcements show; « À faire », the history and the invitation do not" do
    create_message(author: create_team_member(second_factor: false), title: "Rentrée", published_at: 1.hour.ago, audience: "all")
    remove(@student, @classroom, at: 10.days.ago)
    sign_in_as @student

    get student_home_path

    assert_equal %w[student_choose_class student_subjects student_home_announcements], css_select("#student_home [id]").map { it["id"] } & %w[student_choose_class student_subjects student_home_announcements]
    assert_select "#student_to_do, #student_invite_banner, turbo-frame#student_home_recent_activity", 0
  end

  test "eleve-sans-prof CA-3: never had a classroom: « Choisis ta classe » alone, no grid, no exercise of the day" do
    sign_in_as create_student

    get student_home_path

    assert_select "#student_choose_class"
    assert_select "#student_subjects, #student_next_step_daily_block, #student_next_step_daily, #student_class_card", 0
  end

  test "IL-17: a student whose classroom is archived sees « Choisis ta classe » on the home, without any warning" do
    student = create_student(classroom: create_classroom(status: "archived"), first_name: "Aya")
    sign_in_as student

    get student_home_path

    assert_choose_your_classroom
    assert_no_match REMOVED, response.body
  end

  test "IL-14: a student just removed lands on the home without a classroom, told why once, as a warning" do
    remove(@student, @classroom, at: 1.hour.ago)
    sign_in_as @student

    get student_home_path

    assert_choose_your_classroom
    assert_select "#toasts [data-toast-type=warning]", text: including(REMOVED)
    assert_equal REMOVED, tl("show.removed")

    get student_home_path

    assert_choose_your_classroom
    assert_no_match REMOVED, response.body
  end

  test "IL-14: removed again after coming back, the student is told again; a removal of more than 7 days says nothing" do
    remove(@student, @classroom, at: 1.hour.ago)
    sign_in_as @student
    get student_home_path
    Orm::ClassroomStudent.where(student: @student).update_all(left_at: nil, removed_at: nil, removed_by_id: nil)
    remove(@student, @classroom, at: 1.minute.ago)

    get student_home_path

    assert_select "#toasts", text: including(REMOVED)

    old = create_student(classroom: @classroom, first_name: "Aya")
    remove(old, @classroom, at: 8.days.ago)
    sign_out
    sign_in_as old

    get student_home_path

    assert_choose_your_classroom
    assert_no_match REMOVED, response.body
  end

  test "a teacher and the team receive 403" do
    [ create_teacher, create_team_member ].each do |user|
      sign_in_as user

      get student_home_path

      assert_response :forbidden
      sign_out
    end
  end

  # UDR-0066 §3.5 (amendement de l'UDR-0061 §3.3): the footer of the help sheet, « Plus sur Lnclass », carries « Blog »
  # from the first published article (BL-06), a plain link to /blog, which a signed-in student reads without redirect
  # (BL-20, test/integration/communication/articles_test.rb). The sheet itself opens in test/system/communication/help_sheet_test.rb.
  def help_sheet_footer_links
    css_select("dialog#help-sheet nav#help_sheet_links[aria-label='#{I18n.t('shared.help_sheet.footer.label')}'] li a")
      .map { [ it.text.squish, it["href"] ] }
  end

  test "BL-06: without a published article, the footer of the help sheet offers the mission and the legal pages, no « Blog »" do
    create_article(author: create_team_member(team_role: "content", second_factor: false), status: "draft")
    sign_in_as @student

    get student_home_path

    assert_equal [ [ "Notre mission", mission_path ], [ "Protection des données", privacy_path ],
                   [ "Conditions d'utilisation", terms_path ] ], help_sheet_footer_links
  end

  test "BL-06, BL-20: once an article is published, « Blog » leads the footer of the help sheet and links to the list" do
    create_article(title: "Réviser le BEPC en 4 semaines")
    sign_in_as @student

    get student_home_path

    assert_equal [ [ "Blog", blog_path ], [ "Notre mission", mission_path ], [ "Protection des données", privacy_path ],
                   [ "Conditions d'utilisation", terms_path ] ], help_sheet_footer_links
  end

  # UDR-0071 §3.5 (Lot B of the annonces chantier, ADR-0078 §4.3): the announcements of the student, second section of the
  # home, after « À faire »: the direction, then the teachers, then the team, five at most, the dismissed ones left out.
  def announce(author, title, at: 1.hour.ago, **)
    create_message(author:, title:, published_at: at, **)
  end

  def announcement_titles = css_select("#student_home_announcements li article h3").map(&:text)

  def count_queries(&)
    count = 0
    counter = ->(*, payload) { count += 1 unless payload[:name] == "SCHEMA" }
    ActiveSupport::Notifications.subscribed(counter, "sql.active_record", &)
    count
  end

  test "AN-10 — the carousel after the grid and before the history: the direction, the teachers newest first, the team; five cards, then the link" do
    teacher = create_teacher(school: @classroom.school, classrooms: [ @classroom ])
    team = create_team_member(second_factor: false)
    announce(create_school_admin(school: @classroom.school), "Devoirs communs", at: 5.hours.ago, school: @classroom.school)
    [ [ "Fiches 1", 3 ], [ "Fiches 3", 1 ], [ "Fiches 2", 2 ] ].each do |title, hours|
      announce(teacher, title, at: hours.hours.ago, audience: "classrooms", classrooms: [ @classroom ])
    end
    announce(team, "Rentrée ancienne", at: 4.hours.ago, audience: "all")
    announce(team, "Rentrée numérique", at: 30.minutes.ago, audience: "all")
    sign_in_as @student

    get student_home_path

    order = %w[student_next_step student_subjects student_home_announcements student_home_recent_activity]
    assert_equal order, css_select("#student_home [id]").map { it["id"] } & order
    assert_equal [ "Devoirs communs", "Fiches 3", "Fiches 2", "Fiches 1", "Rentrée numérique" ], announcement_titles
  end

  # UDR-0071, amendment of 2026-10-06: the announcements live on the home; no « Toutes les annonces » under the band.
  test "AN-22 — the carousel of the student has no « Toutes les annonces »" do
    announce(create_team_member(second_factor: false), "Rentrée numérique", audience: "all")
    sign_in_as @student

    get student_home_path

    assert_select "#student_home_announcements article h3", "Rentrée numérique"
    assert_select "a[href=?]", announcements_path, 0
  end

  test "AN-11 — no announcement for the student: no announcements band at all" do
    announce(create_team_member(second_factor: false), "Pour les enseignants", audience: "teachers")
    sign_in_as @student

    get student_home_path

    assert_select "#student_home_announcements", 0
  end

  # UDR-0071, amendment of 2026-10-06: all dismissed, the section stays for screen readers only (the target of « Annuler »),
  # without a link.
  test "AN-12 — a dismissed announcement is out of the carousel, on any device; all dismissed, screen readers only" do
    team = create_team_member(second_factor: false)
    dismissed = announce(team, "Rentrée numérique", audience: "all")
    announce(team, "Concours", audience: "all", at: 2.hours.ago)
    dismiss_message(message: dismissed, user: @student)
    sign_in_as @student

    get student_home_path

    assert_equal [ "Concours" ], announcement_titles

    dismiss_message(message: Orm::Message.find_by!(title: "Concours"), user: @student)
    get student_home_path

    assert_select "#student_home_announcements.sr-only" do
      assert_select "ul", 0
      assert_select "p", I18n.t("communication.inboxes.carousel.all_dismissed")
    end
    assert_select "a[href=?]", announcements_path, 0
  end

  # UDR-0075 §3.1 and §3.2 (annonces-v2, Lot B): the card of the carousel takes the theme of its message; a drawing of the
  # team is rebuilt in the strong colour of the theme.
  test "AV-07, AV-08 — the carousel shows each card in its theme, with its drawing of the team" do
    team = create_team_member(second_factor: false)
    bus = create_illustration(name: "Bus scolaire", created_by: team)
    sortie = announce(team, "Sortie", audience: "all", theme: "mangue", illustration: bus)
    rentree = announce(team, "Rentrée numérique", audience: "all", at: 2.hours.ago)
    sign_in_as @student

    get student_home_path

    assert_select "#student_home_announcements li article#announcement_#{sortie.public_id}[data-announcement-theme=mangue]" do
      assert_select "svg.fill-brand-strong[viewBox='0 0 64 64'] > rect"
    end
    assert_select "#student_home_announcements li article#announcement_#{rentree.public_id}[data-announcement-theme=ciel]"
  end

  # AV-08: the drawings of the team come in one query, whatever the number of cards that carry one.
  test "ADR-0067 — the home costs the same number of queries with one announcement or with six" do
    team = create_team_member(second_factor: false)
    drawings = Array.new(2) { |index| create_illustration(name: "Dessin #{index}", created_by: team) }
    sign_in_as @student
    announce(team, "Annonce 0", audience: "all", theme: "mangue", illustration: drawings.first)
    get student_home_path
    one = count_queries { get student_home_path }
    5.times do |index|
      announce(team, "Annonce #{index + 1}", audience: "all", theme: Entities::Communication::Message::THEMES[index],
                                             illustration: index.even? ? drawings[index % 2] : "info")
    end

    assert_equal one, count_queries { get student_home_path }
    assert_equal 5, announcement_titles.size
  end

  # Chantier entree-et-accueil-eleve-allegees, Lot D (UDR accueil-eleve-qr-fenetre-inviter §3.2) : « Ton premier exercice » est une
  # fenêtre du shell (StudentFirstExercisesControllerTest) ; l'accueil n'en garde plus la carte, et ne retire plus rien de ses listes.
  FIRST = "#student_first_exercise".freeze

  test "CA-12: not activated, the card says « Ton premier exercice »; only the deferred frame of the window follows, no card of the window itself" do
    create_exercise(essential: @essential, title: "Les étapes de la méiose")
    sign_in_as @student

    get student_home_path

    ids = css_select("#student_home [id]").map { it["id"] } & %w[student_next_step student_first_exercise student_subjects student_invite_cell]
    assert_equal %w[student_next_step student_subjects], ids
    assert_select FIRST, 0
    assert_select "#student_next_step p.uppercase", text: tl("next_step.first_overline")
    assert_select "turbo-frame#student_first_exercise_prompt[src=?]", student_first_exercise_path
  end

  MORE_SHEET = "dialog#student_more_sheet".freeze

  # Chantier accueil-eleve-grille-plus (UDR accueil-eleve-grille-plus §3), CA-1 ; Lot J (§3.4) : « Plus » seule termine la grille, plus de case « Inviter ».
  test "CA-1: the grid ends with the subjects, then « Plus »; no « Inviter » cell, no « Invite tes camarades » section" do
    sign_in_as @student

    get student_home_path

    ids = css_select("#student_home [id]").map { it["id"] } & %w[student_subjects subject_svt student_invite_cell student_more_cell]
    assert_equal %w[student_subjects subject_svt student_more_cell], ids
    assert_select "nav#student_subjects ul.lg\\:grid-cols-8 > li", 2
    assert_select "#student_invite_classmates, #student_invite_classmates_title, #student_invite_tile", 0
    assert_select "li#student_more_cell.lg\\:hidden button#student_more_button[type=button][aria-haspopup=dialog][aria-controls=student_more_sheet]" do
      assert_select "span.size-14.rounded-full.bg-line.text-ink svg"
      assert_select "span", text: I18n.t("shared.navigation.more.title")
    end
  end

  test "CA-1: with no subject, « Plus » stays and the empty sentence stays under the grid" do
    sign_in_as create_student(classroom: create_classroom(level: create_level))

    get student_home_path

    assert_select "nav#student_subjects li#student_invite_cell", 0
    assert_select "nav#student_subjects li#student_more_cell"
    assert_select "nav#student_subjects > p", text: tl("subjects.empty")
  end

  test "CA-2: without a classroom, « Plus » is there and « Inviter » is not (it is not there with a classroom either)" do
    remove(@student, @classroom, at: 10.days.ago)
    sign_in_as @student

    get student_home_path

    assert_select "nav#student_subjects a#subject_svt"
    assert_select "nav#student_subjects li#student_more_cell #student_more_button"
    assert_select "#student_invite_cell, #student_invite_tile", 0
    assert_select MORE_SHEET
  end

  test "CA-3: the « Plus » sheet is a phone sheet named « Plus », rendered once, with the five entries in four columns, at least a quarter high" do
    sign_in_as @student

    get student_home_path

    assert_select MORE_SHEET, 1
    assert_select "#{MORE_SHEET}.dialog-phone-sheet[aria-labelledby=student_more_sheet-title]"
    assert_select "#student_more_sheet-title", text: I18n.t("shared.navigation.more.title")
    assert_select "#{MORE_SHEET} .min-h-sheet-quarter.max-h-sheet-half.overflow-y-auto ul.grid.grid-cols-4.gap-y-4 > li", NavigationHelper::STUDENT_MORE.size
    assert_select "#{MORE_SHEET} ul.grid li span.size-14.rounded-full svg"
  end

  test "CA-4: once the beta is over, « S'abonner » is a link to the subscription page, inside the top frame" do
    stub_const(Entities::Billing::Offer, :BETA_ENDS_ON, Date.new(2026, 1, 1)) do
      sign_in_as @student

      get student_home_path

      assert_select "#{MORE_SHEET} a[href=?][data-turbo-frame=_top]", billing_subscription_path, text: /#{Regexp.escape(I18n.t("shared.navigation.more.entries.subscribe"))}/
    end
  end

  # UDR-0169 acces-beta : pendant la bêta, aucun lien vers l'abonnement sur l'accueil.
  test "CA-4: during the beta, « S'abonner » says « Bientôt disponible »; no link to the subscription page" do
    sign_in_as @student

    get student_home_path

    assert_select "#{MORE_SHEET} a[href=?]", billing_subscription_path, 0
    assert_select "#{MORE_SHEET} button[type=button][data-action='soon#say']", text: /#{Regexp.escape(I18n.t("shared.navigation.more.entries.subscribe"))}/
  end

  test "CA-5: the entries without a screen are buttons that say « Bientôt disponible » in a polite status; no link" do
    stub_const(Entities::Billing::Offer, :BETA_ENDS_ON, Date.new(2026, 1, 1)) do
      sign_in_as @student
      get student_home_path
    end

    soon = NavigationHelper::STUDENT_MORE.reject(&:route)
    assert_equal 3, soon.size
    assert_select "#{MORE_SHEET} [data-controller=soon][data-soon-message-value=?]", I18n.t("shared.navigation.more.soon") do
      assert_select "button[type=button][data-action='soon#say']", 3
      assert_select "a", 2
      assert_select "a[href=?]", student_revision_sheets_path, text: "Fiches de révision"
      assert_select "p#student_more_status[role=status][aria-live=polite][data-soon-target=status]", text: ""
    end
    soon.each do |entry|
      assert_select "#{MORE_SHEET} button[data-action='soon#say']", text: /#{Regexp.escape(I18n.t("shared.navigation.more.entries.#{entry.key}"))}/
    end
  end

  test "CA-8: the sheet lists the entries of NavigationHelper::STUDENT_MORE, in that order" do
    sign_in_as @student

    get student_home_path

    expected = NavigationHelper::STUDENT_MORE.map { I18n.t("shared.navigation.more.entries.#{it.key}") }
    labels = css_select("#{MORE_SHEET} ul.grid > li").map { it.text.squish }
    assert_equal expected, labels
  end

  test "activation CA-9: whoever the student, the nearest assignment is the card and the others stay in « À faire »" do
    brought = create_student(classroom: @classroom, joined_via: "code")
    @student = brought
    assign_exercise("Méiose, les étapes", due_on: Date.current + 2)
    assign_exercise("Mitose", due_on: Date.current + 3)
    assign_exercise("Fission", due_on: Date.current + 4)
    sign_in_as brought

    get student_home_path

    assert_select "#student_next_step h2", text: "Méiose, les étapes"
    assert_select "#student_to_do li", 2
    assert_select FIRST, 0
  end

  # Activation-eleve (UDR-0174 §3) : l'historique, porte du retour.
  def history = get(student_home_path, headers: { "Turbo-Frame" => "student_home_recent_activity" })

  test "activation CA-11: an activated student finds his copy in progress in the history; the whole line resumes it" do
    complete(create_exercise(essential: @essential), score: 80)
    exercise = create_exercise(essential: @essential, title: "Mitose", questions: 5)
    copy = create_exercise_session(student: @student, exercise:, answered_count: 2)
    # Lot J : un devoir ouvert est la carte ; la copie du conseillé n'en est pas, elle reste dans l'historique.
    assign_exercise("Le devoir", due_on: Date.current + 2)
    sign_in_as @student

    history

    assert_select "turbo-frame#student_home_recent_activity li", 2
    assert_select "a[href=?][aria-label=?]", exercise_session_path(copy.public_id), tl("history.resume_label", title: "Mitose") do
      assert_select "[data-progress]", text: tl("history.in_progress", answered: 2, total: 5)
    end
    assert_select "form[action=?]", exercise_sessions_path(exercise.public_id), 0
  end

  test "activation CA-12: a copy completed at 16/20, out of the pause, can be done again" do
    exercise = create_exercise(essential: @essential, title: "Méiose")
    complete(exercise, score: 80)
    sign_in_as @student

    history

    assert_select "form[action=?] button[aria-label=?]", exercise_sessions_path(exercise.public_id), tl("history.redo_label", title: "Méiose"),
                  text: tl("history.redo")
  end

  test "activation CA-13 (Lot J): the copy in progress the card resumes is not in the history; the completed copies are" do
    copy = create_exercise_session(student: @student, exercise: create_exercise(essential: @essential, title: "Mitose"), answered_count: 1)
    complete(create_exercise(essential: @essential, title: "Méiose"), score: 20)
    sign_in_as @student

    history

    assert_select "a[href=?]", exercise_session_path(copy.public_id), 0
    assert_select "turbo-frame#student_home_recent_activity li", 1
  end

  test "activation CA-14: neither completed nor in progress (an abandoned copy only): no history" do
    create_exercise_session(student: @student, exercise: create_exercise(essential: @essential), status: "abandoned")
    sign_in_as @student

    history

    assert_equal "", css_select("turbo-frame#student_home_recent_activity").text.strip
  end

  test "activation: « Voir plus (n) » counts the completed copies Mon historique lists, not the copies in progress" do
    # Lot J : un devoir ouvert est la carte, aucune copie en cours n'en sort de l'historique.
    assign_exercise("Le devoir", due_on: Date.current + 2)
    complete(create_exercise(essential: @essential), score: 80).update!(completed_at: 1.hour.ago)
    2.times { create_exercise_session(student: @student, exercise: create_exercise(essential: @essential), started_at: 10.minutes.ago) }
    complete(create_exercise(essential: @essential), score: 80).update!(completed_at: 2.hours.ago)
    sign_in_as @student

    history

    assert_select "turbo-frame#student_home_recent_activity li", 3
    assert_select "a#student_history_more", text: "Voir plus (1)"

    # Au-delà des 3 lignes, une copie en cours seulement : pas de « Voir plus ».
    Orm::ExerciseSession.where(status: "completed", student: @student).order(:completed_at).first.update_columns(status: "abandoned", score_percent: nil, completed_at: nil)
    create_exercise_session(student: @student, exercise: create_exercise(essential: @essential), started_at: 3.hours.ago)
    history
    assert_select "a#student_history_more", 0
  end
end
