require "test_helper"

# CL-22, CL-10 (volet élève) — UDR-0011. « Ma classe » : la classe principale de l'élève, le code de la classe en
# majuscules. Jamais la liste nominative : aucun nom de camarade dans la page. Amendement du 2026-10-02 (UDR-0057) : ni
# sous-titre ni aide permanente, aucune action principale. UDR-0076 §3.2 : sous la classe, les cours des exercices
# assignés en carrousel, les exercices assignés pas encore faits, puis les exercices traités au meilleur score.
class Classroom::StudentClassroomsControllerTest < ActionDispatch::IntegrationTest
  # SobrietyAssertions::PRIMARY_ACTION, read here by assert_select: the browser assertions are for system tests.
  PRIMARY_ACTION = SobrietyAssertions::PRIMARY_ACTION.split(", ").map { "#main #{it}" }.join(", ").freeze

  # Lot J : la fenêtre du QR (fermée) porte son bouton WhatsApp ; l'action principale de la page est ce qui se voit.
  def primary_actions = css_select(PRIMARY_ACTION).reject { it.ancestors("dialog").any? }

  setup do
    @classroom = create_classroom(name: "Tle D 1", school: create_school(name: "Lycée Classique"),
                                  level: create_level(name: "Tle"), series: create_series(name: "D"), school_year: "2026-2027")
    @student = create_student(classroom: @classroom, first_name: "Aya", last_name: "Kouassi")
  end

  def tl(key, **) = I18n.t("classroom.student_classrooms.#{key}", **)
  def including(text) = /#{Regexp.escape(text)}/

  test "the student sees their classroom and its code in capitals, and the name of no other student" do
    create_student(classroom: @classroom, first_name: "Koffi", last_name: "Yapo")
    sign_in_as @student

    get student_classroom_path

    assert_response :success
    assert_select "title", "Ma classe · Élève · Lnclass"
    # UDR-0173 §3 (écran intérieur) : ni en-tête ni menu ; la flèche retour vers l'accueil et le grand titre.
    assert_select "#main a#inner_back[href=?][aria-label]", student_home_path
    assert_select "h1", text: tl("show.title")
    assert_select "header.h-bar, #main nav", 0
    # La classe tient dans le sous-titre, sans effectif ni liste de ses élèves.
    assert_select "#inner_subtitle", text: "Tle D 1 · Tle · D · Lycée Classique · 2026-2027"
    # IL-02, UDR-0081 §3.8 : plus de code de classe, sans rien à la place.
    assert_select "[id*=join_code]", 0
    assert_no_match(/Code de la classe/, response.body)
    # FU-27 : rien à copier non plus.
    assert_select "[data-controller~=clipboard]", 0
    assert_select "button, a", text: /Copier/, count: 0
    # Hors de la fenêtre du QR (« élèves et enseignants » y invite à s'inscrire), aucune liste d'élèves.
    page = css_select("#student_classroom").first.dup
    page.css("dialog").each(&:remove)
    assert_no_match(/élève/, page.text)
    # Ni effectif nu : deux élèves dans la classe, aucun « 2 » isolé (l'année « 2026-2027 » n'en est pas un).
    assert_no_match(/(?<![\d-])2(?![\d-])/, css_select("#inner_subtitle").text)
    assert_no_match "Yapo", response.body
    assert_no_match "Koffi", response.body
  end

  def course_named(name, material: svt)
    create_course(name:, material:, level: @classroom.level, series: @classroom.series)
  end

  def svt = @svt ||= create_material(name: "SVT", category: "science")

  def assign(title, course:, at: 1.hour.ago)
    create_exercise(essential: create_essential(course:), title:).tap do
      create_assignment(classroom: @classroom, assignable: it, assigned_at: at)
    end
  end

  # The medal that closing records for a copy with an answer (record_medal); blank: a copy without any answer, which has none.
  def complete(exercise, score, at:, blank: false)
    create_exercise_session(student: @student, exercise:, status: "completed", score_percent: score)
      .tap { it.update!(completed_at: at) }.tap { record_medal(it) unless blank }
  end

  # CA-13, CA-16 (prepare-interros-cahier, Lot F) : un exercice assigné se lit sur une feuille, avec « Rendre à l'enseignant » ;
  # une session commencée n'y change rien, et ni note ni correction n'est écrite avant le rendu.
  test "CA-16: an assigned exercise is on a sheet with « Rendre à l'enseignant », without grade nor correction, even after a started session" do
    exercise = assign("En cours", course: course_named("Génétique"))
    create_exercise_session(student: @student, exercise:, status: "started")
    sign_in_as @student

    # sujet-avant-de-commencer, Lot B : « Ma classe » ne porte qu'une case ; la feuille est sur sa page à remplir.
    get student_classroom_path
    assert_select "#student_classroom_assigned .ps-sheet", 0
    assert_select "#student_classroom_assigned li a", 1

    get fill_student_assigned_sheet_path("devoir-#{Orm::ClassroomAssignment.sole.public_id.downcase}")

    assert_select ".ps-sheet #sheet-exercise-#{exercise.public_id}" do
      assert_select "button", text: I18n.t("catalog.courses.sheets.hand_in")
      assert_select "input[name=assignment_public_id][value=?]", Orm::ClassroomAssignment.sole.public_id
      assert_select "button", text: I18n.t("catalog.courses.sheets.check"), count: 0
      assert_select "a", text: I18n.t("catalog.courses.sheets.see_correction"), count: 0
    end
    assert_select ".ps-footer .ps-link-button", 0
    assert_no_match "Commencer", css_select(".ps-page").text
  end

  def sections = css_select("#student_classroom [id^=student_classroom_]:not([id$=_title]):not([id$=_action])").map { it["id"] }
  def without_invite = sections - %w[student_classroom_invite]

  # UDR-0173 §3 (règle 1) : d'abord ce qui est à faire, « Exercices assignés », puis « Fiches de cours », puis « Exercices
  # traités », en une colonne, chacune en carte blanche.
  test "what to do first: the assigned exercises, then the courses, then the treated exercises" do
    create_teacher(school: @classroom.school, classrooms: [ @classroom ])
    exercise = assign("Méiose", course: course_named("Génétique"))
    complete(exercise, 80, at: 1.minute.ago)
    sign_in_as @student

    get student_classroom_path

    assert_equal %w[student_classroom_assigned student_classroom_courses student_classroom_treated], without_invite
    assert_select "#student_classroom section > div.rounded-card.bg-white", 3
    assert_select "#student_classroom [class*='lg:grid-cols']", 0
  end

  # CA-E3 (mvp-teacher-student, option A) : avec une fiche à revoir, la section vient juste après « Exercices assignés »,
  # dans la même colonne, une ligne par fiche vers la fiche de cours ; sans fiche à revoir, rien.
  test "CA-E3: « Notions à revoir » comes before the treated exercises, one link per sheet to review" do
    create_teacher(school: @classroom.school, classrooms: [ @classroom ])
    course = course_named("Génétique")
    gap = create_gap(student: @student, essential: create_essential(course:, name: "La méiose"))
    sign_in_as @student

    get student_classroom_path

    assert_equal %w[student_classroom_gaps student_classroom_treated], without_invite
    assert_select "#student_classroom_gaps" do
      assert_select "h2, h3", text: tl("pending_gaps.title")
      # suivi-classe-lecon CA-9 : le seul exercice publié de la fiche est celui de la copie ratée ; c'est lui qui est proposé.
      sheet = course_sheet_path(course.slug, "notion-#{gap.essential.slug}", anchor: "sheet-exercise-#{gap.source_session.exercise.public_id}")
      assert_select "a[href=?]", sheet, text: including("La méiose")
    end
  end

  test "CA-E3: without a sheet to review, no « Fiches à revoir » section" do
    create_gap(student: @student, essential: create_essential(course: course_named("Génétique")), status: "remediated")
    sign_in_as @student

    get student_classroom_path

    assert_select "#student_classroom_gaps", 0
    assert_no_match(/#{Regexp.escape(tl("pending_gaps.title"))}/, response.body)
  end

  # CA-3 (UDR-0086 §3.3) : sans enseignant sur Lnclass, la carte titrée sous celle de la classe, et le partage WhatsApp de
  # l'accueil (ADR-0089 §4.3) : la classe, l'établissement, le lien d'inscription enseignant, dans un nouvel onglet.
  test "a classroom without a teacher on Lnclass: the « Aucun enseignant » card and « Inviter mon enseignant », its only action" do
    create_teacher(school: @classroom.school, classrooms: [ create_classroom(school: @classroom.school) ])
    sign_in_as @student

    get student_classroom_path

    assert_equal %w[student_classroom_invite student_classroom_no_teacher student_classroom_practice], sections
    message = I18n.t("classroom.student_homes.invite_teacher.message", classroom: "Tle D 1", school: "Lycée Classique",
                                                                      link: new_teacher_registration_url)
    assert_select "section#student_classroom_no_teacher[aria-labelledby=student_classroom_no_teacher_title]" do
      assert_select "h2#student_classroom_no_teacher_title", text: tl("no_teacher.title")
      assert_select "p", text: tl("no_teacher.description")
      assert_select "a.ui-button-primary[href=?][target=_blank][rel=noopener][aria-label=?]",
                    "https://wa.me/?text=#{ERB::Util.url_encode(message)}",
                    I18n.t("classroom.student_homes.invite_teacher.action_label"),
                    text: I18n.t("classroom.student_homes.invite_teacher.action")
    end
    assert_equal 1, primary_actions.size
  end

  # CA-4 (UDR-0086 §3.3, UDR-0057 R1) : avec un enseignant, ni carte ni action, même avec des exercices à faire, et jamais
  # la liste des enseignants.
  test "a classroom with a teacher: neither the card nor any action, and no list of the teachers" do
    create_teacher(school: @classroom.school, classrooms: [ @classroom ], first_name: "Moussa", last_name: "Diabaté")
    assign("Méiose", course: course_named("Génétique"))
    sign_in_as @student

    get student_classroom_path

    assert_select "#student_classroom_no_teacher", 0
    assert_no_match I18n.t("classroom.student_homes.invite_teacher.action"), response.body
    assert_no_match "Diabaté", response.body
    # Le lien WhatsApp du support (« Besoin d'aide ? », support_helper) reste dans la coque ; la page n'en a aucun.
    # Seul le partage du QR de l'établissement (dans sa fenêtre fermée) en a un.
    assert_equal [ "student_school_qr_whatsapp" ], css_select("#student_classroom a[href*='wa.me']").map { it["id"] }
    assert_equal 0, primary_actions.size
  end

  # CA-4 : les cours des exercices assignés, une ligne chacun vers sa page ; un cours sans exercice assigné n'y est pas.
  test "the assigned courses: one line per course of an assigned exercise, to the course page" do
    genetics = course_named("Génétique")
    functions = course_named("Fonctions", material: create_material(name: "Mathématiques"))
    assign("Méiose", course: genetics, at: 2.hours.ago)
    assign("Dérivées", course: functions, at: 1.hour.ago)
    course_named("Sans exercice")
    sign_in_as @student

    get student_classroom_path

    assert_select "#student_classroom_courses" do
      assert_select "h2", text: tl("show.courses_title")
      assert_select "li a[href=?]", course_path(functions.slug), text: including("Fonctions")
      assert_select "li a[href=?]", course_path(genetics.slug), text: including("SVT · #{tl("course_card.assigned", count: 1)}")
    end
    assert_equal [ "course_#{functions.slug}", "course_#{genetics.slug}" ], css_select("#student_classroom_courses li[id]").map { it["id"] }
    assert_no_match "Sans exercice", response.body
  end

  # CA-13, CA-14 : un envoi, une feuille ; 3 exercices ou plus « Prépare devoirs », 1 ou 2 « Prépare interros » ; la plus récente en haut.
  test "CA-13, CA-14: one sheet per send, the right form by count, the newest first; an exercise already done stays on its sheet" do
    genetics = course_named("Génétique")
    notion = create_essential(course: genetics, name: "La méiose", sheet: { "remember" => "Deux divisions." })
    send_batch = lambda do |count, at, batch|
      Array.new(count) { create_exercise(essential: notion) }.each do
        create_assignment(classroom: @classroom, assignable: it, assigned_at: at, batch_public_id: batch)
      end
    end
    three = send_batch.(3, 2.hours.ago, "BATCHTHREEXXXX")
    two = send_batch.(2, 1.hour.ago, "BATCHTWOXXXXXX")
    complete(three.first, 90, at: 1.minute.ago)
    sign_in_as @student

    get student_classroom_path

    rows = css_select("#student_classroom_assigned li")
    assert_equal %w[devoir-batchtwoxxxxxx devoir-batchthreexxxx], rows.map { it["id"] }
    assert_equal [ student_assigned_sheet_path("devoir-batchtwoxxxxxx"), student_assigned_sheet_path("devoir-batchthreexxxx") ],
                 rows.map { it.at_css("a")["href"] }
    assert_equal "La méiose Prépare interros n°1", rows.first.text.squish
    # Porteur, 2026-11-24 : plus de compte des exercices réussis sur la ligne.
    assert_select "#student_classroom_assigned li", text: %r{\d+\s*/\s*\d+}, count: 0
    assert_match(/\ADEVOIR DU .* Prépare devoirs n°1\z/, rows.last.text.squish)

    # La lecture est une épreuve (sans « À retenir » ni « Notions mobilisées »), la feuille à remplir garde les siens.
    get student_assigned_sheet_path("devoir-batchtwoxxxxxx")
    assert_select ".ps-paper-name", text: "Prépare interros n°1 · La méiose"
    assert_select ".ps-remember", 0
    assert_select ".ps-paper-exercise", two.size
    get fill_student_assigned_sheet_path("devoir-batchtwoxxxxxx")
    assert_select ".ps-title", text: "Prépare interros n°1"
    assert_select ".ps-subject", text: "La méiose"
    assert_select ".ps-remember", text: including("Deux divisions.")
    assert_select ".ps-exercise", two.size
    get student_assigned_sheet_path("devoir-batchthreexxxx")
    assert_select ".ps-paper-name", text: /\APrépare devoirs n°1 · DEVOIR DU /
    assert_select ".ps-remember", 0
    assert_select ".ps-paper-exercise", three.size
    get fill_student_assigned_sheet_path("devoir-batchthreexxxx")
    assert_select ".ps-title", text: "Prépare devoirs n°1"
    assert_select ".ps-subject", text: /\ADEVOIR DU /
    assert_select ".ps-remember", text: including("Notions mobilisées :")
    assert_select ".ps-exercise", three.size
    assert_select "#student_classroom_assigned button[data-action='reveal#more']", 0
  end

  test "CA-14: two exercises of different notions: no « À retenir »" do
    genetics = course_named("Génétique")
    [ create_exercise(essential: create_essential(course: genetics, sheet: { "remember" => "A" })),
      create_exercise(essential: create_essential(course: genetics, sheet: { "remember" => "B" })) ].each do
      create_assignment(classroom: @classroom, assignable: it, batch_public_id: "BATCHMIXEDXXXX")
    end
    sign_in_as @student

    get student_classroom_path

    assert_select "#student_classroom_assigned li", text: including("Prépare interros n°1")
    get student_assigned_sheet_path("devoir-batchmixedxxxx")
    assert_select ".ps-header-title", text: "PRÉPARE INTERROS", match: :first
    assert_select ".ps-remember", 0
  end

  # Sécurité : seule la classe de l'élève est lue.
  test "a student never reads the sheets of another classroom" do
    other_classroom = create_classroom(level: @classroom.level, series: @classroom.series, name: "Tle D 2")
    create_assignment(classroom: other_classroom, assignable: create_exercise(essential: create_essential(course: course_named("Secret"))),
                      batch_public_id: "BATCHOTHERXXXX")
    sign_in_as @student

    get student_classroom_path

    assert_select "#student_classroom_assigned", 0
    assert_no_match "Secret", response.body
  end

  # CA-6 : une ligne par exercice traité, au meilleur score sur 20, vers le résultat de sa dernière session.
  test "the treated exercises: best medal, newest first, to the result of the last session, 3 lines then « Voir plus »" do
    genetics = course_named("Génétique")
    redone = create_exercise(essential: create_essential(course: genetics), title: "Refait")
    complete(redone, 40, at: 3.hours.ago)
    last = complete(redone, 80, at: 10.minutes.ago)
    (1..3).each { complete(create_exercise(essential: create_essential(course: genetics), title: "Traité #{it}"), 50, at: it.days.ago) }
    complete(create_exercise(essential: create_essential(course: genetics), title: "Autre élève"), 100, at: 1.minute.ago)
      .update!(student: create_student(classroom: @classroom))
    sign_in_as @student

    get student_classroom_path

    assert_select "#student_classroom_treated [data-controller=reveal]" do
      assert_select "li", 4
      assert_select "li:not([hidden])", 3
      # UDR-0173 règle 7 : toute la ligne mène au résultat (la copie) ; la médaille à droite.
      assert_select "li:first-child a[href=?]", exercise_session_result_path(last.public_id), text: including("Refait")
      assert_select "li:first-child", text: including("Or")
      assert_select "li:first-child", text: including("SVT · ")
      assert_select "li:first-child [data-grade]", "16/20"
      assert_select "#student_classroom_treated", text: /%/, count: 0
      assert_select "button[data-action='reveal#more']"
    end
    assert_no_match "Autre élève", response.body
  end

  # CA-6 (UDR-0086 §3.4, amendé par l'UDR médailles) : la médaille enregistrée de chaque exercice traité, Bronze dès une réponse,
  # « Pas encore » pour des copies vides seulement, sans note ; la note sur 20 au-dessus de la médaille (porteur, 2026-11-24) ; jamais de rouge.
  test "each treated exercise shows its grade and medal, Bronze at least, never red" do
    genetics = course_named("Génétique")
    complete(create_exercise(essential: create_essential(course: genetics), title: "Réussi"), 75, at: 2.hours.ago)
    complete(create_exercise(essential: create_essential(course: genetics), title: "À revoir"), 45, at: 1.hour.ago)
    # UDR-0090 §4 : la règle se lit sur la note affichée : 68 % s'affiche 14/20 (Argent), 66 % 13/20 (Bronze).
    complete(create_exercise(essential: create_essential(course: genetics), title: "Juste"), 68, at: 3.hours.ago)
    complete(create_exercise(essential: create_essential(course: genetics), title: "Presque"), 66, at: 4.hours.ago)
    complete(create_exercise(essential: create_essential(course: genetics), title: "Vide"), 0, at: 5.hours.ago, blank: true)
    sign_in_as @student

    get student_classroom_path

    assert_select "#student_classroom_treated" do
      assert_select "li:nth-child(1)", text: including("9/20 Bronze Médaille Bronze")
      assert_select "li", text: including("Argent Médaille Argent"), count: 2
      assert_select "li", text: including("14/20 Argent"), count: 1
      assert_select "li", text: including("13/20 Bronze"), count: 1
      assert_select "li", text: including("Bronze Médaille Bronze"), count: 2
      # Une copie vide n'a pas de médaille : « Pas encore », comme son résultat.
      assert_select "li", text: including("Pas encore"), count: 1
      assert_select "li", text: including("0/20"), count: 0
      assert_select "li", text: %r{%|Acquis|Fragile|difficulté}, count: 0
    end
    assert_select "#student_classroom_treated [class*=red], #student_classroom_treated [class*=error], #student_classroom_treated [class*=danger]", 0
  end

  # L'échéance d'un devoir reçu : « À rendre le … » sous le titre de sa feuille.
  test "the due date of a received sheet is written under its title" do
    exercise = assign("Pour demain", course: course_named("Génétique"), at: 1.day.ago)
    Orm::ClassroomAssignment.find_by!(assignable_id: exercise.id).update!(due_on: Date.current + 2)
    sign_in_as @student

    get student_classroom_path

    due = I18n.t("classroom.student_classrooms.assigned_sheet.due_on", date: I18n.l(Date.current + 2, format: :due_long))
    assert_select "#student_classroom_assigned li", text: including(due)
    # sujet-comme-une-epreuve : la lecture n'a pas de sous-titre ; l'échéance reste sous le titre de la feuille à remplir.
    get fill_student_assigned_sheet_path("devoir-#{Orm::ClassroomAssignment.sole.public_id.downcase}")
    assert_select ".ps-title-block", text: including(due)
  end

  # UDR-0173 règle 2 : aucune section vide n'est rendue ; sans rien du tout, une seule phrase dit ce qui viendra.
  test "nothing assigned, nothing treated: no empty section, one sentence" do
    sign_in_as @student

    get student_classroom_path

    assert_select "#student_classroom_courses, #student_classroom_assigned, #student_classroom_treated, #student_classroom_gaps", 0
    assert_select "#student_classroom", text: including(tl("practice.description"))
    assert_select "#main [data-controller=reveal]", 0
    assert_no_match(/Rien à faire/, response.body)
    # Cul-de-sac évité : un seul bouton vers les cours de son niveau (la liste est déjà filtrée sur son niveau).
    assert_select "#student_classroom_practice h2", text: tl("practice.title")
    assert_select "#student_classroom_practice a[href=?]", courses_path, text: including(tl("practice.action")), count: 1
  end

  # Lot J (UDR accueil-eleve-ton-prochain-exercice §3.5) : « Ma classe » n'est jamais un cul-de-sac : la ligne « Inviter des camarades » reste
  # dans tous les états, et sans rien d'autre, « Entraîne-toi seul » prend la place du reste.
  test "J: the invite line leads the screen in every state, before the other sections" do
    sign_in_as @student
    get student_classroom_path
    assert_equal %w[student_classroom_invite student_classroom_no_teacher student_classroom_practice], sections

    assign("Méiose", course: course_named("Génétique"))
    get student_classroom_path
    assert_equal "student_classroom_invite", sections.first
    assert_select "#student_classroom_practice", 0
  end

  # E5 écrit empty_state_seen quand « Entraîne-toi seul » est seule à l'écran ; le contrôleur et la vue lisent la même condition
  # (@practice), jamais deux copies : l'événement et la carte vont ensemble, dans les quatre cas qui remplissent l'écran.
  def seen_events = Orm::AnalyticsEvent.where(name: "empty_state_seen", user_id: @student.id).count

  test "J: nothing at all: « Entraîne-toi seul » is shown and empty_state_seen is written, once a day" do
    sign_in_as @student

    2.times { get student_classroom_path }

    assert_select "#student_classroom_practice", 1
    assert_equal 1, seen_events
  end

  test "J: an assigned exercise fills the screen: no « Entraîne-toi seul », no event" do
    assign("Devoir", course: course_named("Cours A"))
    sign_in_as @student

    get student_classroom_path

    assert_select "#student_classroom_practice", 0
    assert_equal 0, seen_events
  end

  test "J: a sheet to review fills the screen: no « Entraîne-toi seul », no event" do
    create_gap(student: @student, essential: create_essential(course: course_named("Cours B")))
    sign_in_as @student

    get student_classroom_path

    assert_select "#student_classroom_practice", 0
    assert_equal 0, seen_events
  end

  test "J: a treated exercise fills the screen: no « Entraîne-toi seul », no event" do
    exercise = create_exercise(essential: create_essential(course: course_named("Cours C")))
    create_exercise_session(student: @student, exercise:, status: "completed", score_percent: 80)
    sign_in_as @student

    get student_classroom_path

    assert_select "#student_classroom_practice", 0
    assert_equal 0, seen_events
  end

  # ADR-0076 §4.1 (CA-8) : la page est personnelle, jamais dans un cache partagé ; ADR-0067 : un nombre fixe de requêtes.
  test "ADR-0076 — Ma classe is never public in a cache, and costs one round trip without a lazy frame" do
    sign_in_as @student

    get student_classroom_path

    assert_match(/private|no-store/, response.headers["Cache-Control"])
    assert_no_match(/public/, response.headers["Cache-Control"])
    assert_select "turbo-frame[src]", 0
  end

  def count_queries(&)
    count = 0
    counter = ->(*args) { count += 1 unless args.last[:name] == "SCHEMA" }
    ActiveSupport::Notifications.subscribed(counter, "sql.active_record", &)
    count
  end

  # PRD §7 : has_teacher se lit dans la requête de l'en-tête ; avec ou sans enseignant, le même nombre de requêtes.
  test "ADR-0067 — the same number of queries with and without a teacher" do
    assign("Méiose", course: course_named("Génétique"))
    sign_in_as @student
    without = count_queries { get student_classroom_path }
    assert_select "#student_classroom_no_teacher"

    create_teacher(school: @classroom.school, classrooms: [ @classroom ])
    with = count_queries { get student_classroom_path }

    assert_select "#student_classroom_no_teacher", 0
    assert_equal without, with
  end

  test "a classroom without series: the level alone" do
    classroom = create_classroom(level: create_level(name: "6ème"))
    sign_in_as create_student(classroom:)

    get student_classroom_path

    assert_select "#inner_subtitle", text: /\A#{Regexp.escape(classroom.name)} · 6ème · /
    assert_select "#inner_subtitle", text: /6ème · 6ème|· ·/, count: 0
  end

  test "CL-10: the student receives 403 on the teacher page of their own classroom" do
    sign_in_as @student

    get classroom_path(@classroom.public_id)

    assert_response :forbidden
    assert_no_match "KFM37", response.body
  end

  test "IL-14: a student without an active classroom: one redirection, to the home that offers to choose one" do
    sign_in_as create_student

    get student_classroom_path

    assert_redirected_to student_home_path
    follow_redirect!
    assert_response :success
  end

  test "a teacher and the team receive 403" do
    [ create_teacher, create_team_member ].each do |user|
      sign_in_as user

      get student_classroom_path

      assert_response :forbidden
      sign_out
    end
  end
end
