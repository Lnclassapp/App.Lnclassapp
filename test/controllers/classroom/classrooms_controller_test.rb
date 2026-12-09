require "test_helper"

# CL-10, CL-04 (affichage), ID-15 (émission par l'enseignant) — UDR-0027. La page d'une classe, pour l'enseignant qui y
# enseigne et pour l'équipe : en-tête et code en majuscules, liste des élèves avec le bouton du code de récupération.
# ADR-0072, UDR-0027 (amendée le 2026-10-02) : « Cours assignés » est retiré, un cours ne s'assignant plus. Un élève reçoit 403 : il voit le code de sa classe sur ses propres pages, jamais la liste nominative.
# Lot E de fonctions-espace-eleve (UDR-0062 §3.4) : jours de séance de l'enseignant, exercices assignés et leurs trois
# comptes (le bloc « Cours » en est parti : UDR enseignant sans répétition).
# Finitions (UDR-0054, FU-02, FU-07, FU-08, FU-26, FU-48) : titre, retour selon le rôle, copie par le contrôleur unique,
# « Chercher un élève » dans le frame de la liste.
class Classroom::ClassroomsControllerTest < ActionDispatch::IntegrationTest
  setup do
    @school = create_school(name: "Lycée Classique d'Abidjan", sigle: "LCA")
    @classroom = create_classroom(school: @school, level: create_level(name: "6ème"), name: "6ème 1",
                                  max_students: 60)
    # UDR classe-enseignant-wave §3.1 : l'enseignant ne lit que les devoirs de ses matières ; les exercices de ces tests
    # sont de la sienne, sauf ceux qui nomment un autre cours.
    @material = create_material(name: "Mathématiques", category: "science")
    @course = create_course(material: @material)
    @teacher = create_teacher(school: @school, material: @material, classrooms: [ @classroom ])
  end

  def create_exercise(course: nil, **) = super(course: course || @course, **)

  def scope = "classroom.classrooms"

  # ADR-0098, UDR-0111 : modifier une classe est un geste de l'équipe et de la direction, pas de l'enseignant.
  test "l'enseignant de la classe n'a ni lien ni texte « Modifier la classe »" do
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "a[href*='classroom-settings'], a[href*='classroom_settings']", count: 0
    assert_no_match(/Modifier la classe/, response.body)
  end

  test "l'enseignant de la classe voit l'en-tête (titre, sigle et année), le lien dans le menu ⋮ et ses élèves, sans « Cours assignés » (le code est dans le bloc du lien, CA-7)" do
    course = create_course(name: "Nombres entiers", material: @material)
    create_assignment(classroom: @classroom, assignable: create_exercise(essential: create_essential(course:)), by: @teacher)
    awa = create_student(classroom: @classroom, first_name: "Awa", last_name: "Bamba", contact: "0102030405")
    session = create_exercise_session(student: awa, status: "completed", score_percent: 85)
    create_student(classroom: @classroom, first_name: "Koffi", last_name: "Yao")
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "title", text: "6ème 1 · Enseignant · Lnclass"
    # UDR classe-enseignant-wave §3.2 : flèche retour et grand titre ; « LCA · 2026-2027 » dessous, le sigle et non le nom.
    assert_select "a#inner_back[href='#{teacher_home_path}'][aria-label=?]", I18n.t("shared.screens.back")
    assert_select "main h1", text: "6ème 1"
    assert_select "#inner_subtitle", text: /\ALCA · #{@classroom.school_year}/
    assert_select "#inner_subtitle", text: /Lycée Classique d'Abidjan/, count: 0
    assert_select "img[src*='lnclass-teacher']", 0
    # IL-02, UDR-0081 §3.6 : le bloc du lien (avec le code) est dans la fenêtre « Inscrire des élèves », ouverte par le menu ⋮.
    assert_select "#classroom_screen > #classroom_link", 0
    assert_select "dialog#classroom-invite #classroom_link", 1
    assert_select "[data-dropdown-target=menu] button[aria-controls=classroom-invite]", text: /#{I18n.t("#{scope}.menu.invite")}/
    assert_select "#classroom_headcount, details", 0
    assert_select "#classroom_roster_title", text: /#{I18n.t("#{scope}.roster.title", count: 2)}/
    assert_no_match(%r{2 / 60|sur 60}, response.body)

    assert_select "#assigned_courses", 0
    assert_no_match(/Cours assignés|Nombres entiers/, response.body)

    assert_select "#classroom_roster form#classroom-roster-search[method=get][action='#{classroom_path(@classroom.public_id)}']" \
                  "[role=search][data-controller=search][data-turbo-frame=classroom_roster_list]" \
                  "[aria-label=?]", I18n.t("#{scope}.roster.search_label") do
      assert_select "input[type=search][name=q][placeholder=?][data-action~='search#queue']", I18n.t("#{scope}.roster.search_label")
      assert_select "button[type=submit][data-search-target=button]"
    end
    assert_select "#classroom_roster turbo-frame#classroom_roster_list" do
      assert_select "[aria-live=polite]", text: I18n.t("#{scope}.roster.count", count: 2)
      assert_select "li", 2
    end
    assert_select "#classroom_roster li", 2
    assert_select "#student_#{awa.public_id}", text: /Awa Bamba/
    # IE-22, maquette 10 : la ligne n'a plus de numéro (il est sur la fiche) ; le numéro complet n'est nulle part.
    assert_select "#student_#{awa.public_id}", text: /01 ••|••/, count: 0
    assert_no_match(/0102030405|01 02 03 04 05/, response.body)
    assert_select "#classroom_roster a[href^='tel:'], #classroom_roster [data-controller~=clipboard]", 0
    assert_select "#student_#{awa.public_id}", text: /85 %/, count: 0
    assert_select "#student_#{awa.public_id} a[href='#{exercise_session_result_path(session.public_id)}']", 0
    # rapports-de-classe (UDR-0108 §3.2, memo Q4) : la photo et le nom mènent à la fiche ; plus de menu ⋮ ni de fenêtre de
    # retrait sur la ligne : le code de récupération et le retrait sont sur la fiche.
    assert_select "#student_#{awa.public_id} a[href='#{classroom_student_path(@classroom.public_id, awa.public_id)}']" \
                  "[data-turbo-frame=_top]", text: /Awa Bamba/
    assert_select "#classroom_roster button[aria-haspopup=menu], #classroom_roster dialog, #classroom_roster [role=menu]", 0
    assert_select "#classroom_roster a[href='#{account_pin_recovery_codes_path(awa.public_id)}']", 0
    assert_select "#classroom_roster form[action='#{account_pin_recovery_codes_path(awa.public_id)}']", 0
  end

  test "IE-22 : quelle que soit la voie de l'enseignant, et pour l'équipe, la liste n'a aucun numéro d'élève" do
    student = create_student(classroom: @classroom, contact: "0701020304")
    # La connexion est limitée à 5 essais par minute : les voies qui voyaient tout sous Q22 (collègue, ancien code), une
    # voie sans preuve, et l'équipe. La requête ne lit pas la voie : elle masque pour tout lecteur (ClassroomOverviewQueryTest).
    readers = %w[colleague code standard].map do |channel|
      create_teacher(school: @school, classrooms: [ @classroom ]).tap do
        Orm::TeacherProfile.where(user_id: it.id).update_all(joined_via: channel)
      end
    end

    (readers + [ create_team_member ]).each do |reader|
      sign_in_as reader
      get classroom_path(@classroom.public_id)

      assert_response :success
      assert_select "#student_#{student.public_id}", 1
      assert_select "#student_#{student.public_id}", text: /••/, count: 0
      assert_no_match(/0701020304|07 01 02 03 04/, response.body)
      assert_select "#classroom_roster a[href^='tel:']", 0
      sign_out
    end
  end

  # CA-15 (UDR suivi-de-la-classe-sur-une-lecon §3.4) : « Jours de séance » de retour, pour l'enseignant de la classe seul.
  test "CA-15 : l'enseignant lit ses jours de séance sous le titre, « Jours de séance » du menu ⋮ ouvre la fenêtre" do
    [ 4, 1 ].each { Orm::ClassroomSessionDay.create!(teacher: @teacher, classroom: @classroom, weekday: it) }
    create_student(classroom: @classroom)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "#inner_subtitle", text: "LCA · #{@classroom.school_year} · séances le lundi et jeudi"
    assert_select "[data-dropdown-target=menu] a[href='#{edit_classroom_session_days_path(@classroom.public_id)}'][data-turbo-frame=modal]",
                  text: /#{I18n.t("#{scope}.menu.session_days")}.*lundi et jeudi/m
    assert_select "#classroom_session_days", 0
  end

  test "CA-15 : sans jour renseigné, le sous-titre et le menu ⋮ le rappellent à l'enseignant" do
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_select "#inner_subtitle", text: /#{I18n.t("#{scope}.show.sessions_unset")}/
    assert_select "[data-dropdown-target=menu] a[href='#{edit_classroom_session_days_path(@classroom.public_id)}'][data-turbo-frame=modal]",
                  text: /#{I18n.t("#{scope}.menu.session_days_unset")}/
  end

  test "CA-15 : l'équipe ne voit pas les jours de séance" do
    Orm::ClassroomSessionDay.create!(teacher: @teacher, classroom: @classroom, weekday: 1)
    sign_in_as create_team_member

    get classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "#inner_subtitle", text: /séances|jours de séance/, count: 0
    assert_select "a[href='#{edit_classroom_session_days_path(@classroom.public_id)}']", 0
  end

  test "ADR-0088 : la page d'une classe archivée n'existe plus, pour l'enseignant comme pour l'équipe : 404" do
    classroom = create_classroom(school: @school, status: "archived")
    Orm::TeacherClassroom.create!(teacher: @teacher, classroom:)
    student = create_student(classroom:)
    sign_in_as @teacher

    get classroom_path(classroom.public_id)

    assert_response :not_found
    assert_no_match(/#{student.last_name}/, response.body)

    sign_in_as create_team_member
    get classroom_path(classroom.public_id)

    assert_response :not_found
  end

  # UDR classe-enseignant-wave §3.2 : « 10/40 » à droite de la ligne, « faits » dessous.
  def assert_progress(assignment, done, total)
    assert_select "li#assignment_#{assignment.public_id} span", text: "#{done}/#{total}"
    assert_select "li#assignment_#{assignment.public_id} span", text: I18n.t("#{scope}.assignments.done_caption")
  end

  # CA-I1 (UDR enseignant §3.5, §3.3) : le format de « Cette semaine » : titre, matière et échéance, barre, « 18 / 25 faits »,
  # pastille « 7 en retard » (pas fait et échu) ou « pas encore ».
  test "CA-I1 : la ligne du devoir échu dit « 18/25 faits » avec « 7 en retard » et mène à son suivi" do
    exercise = create_exercise(title: "La méiose")
    assignment = travel_to(Time.zone.local(2026, 10, 5, 9)) do
      create_assignment(classroom: @classroom, assignable: exercise, by: @teacher, due_on: Date.new(2026, 10, 8))
    end
    { 8 => 15, 9 => 3, nil => 7 }.each do |day, count|
      count.times do
        student = create_student(classroom: @classroom)
        next unless day

        create_exercise_session(student:, exercise:, status: "completed", classroom_assignment: assignment,
                                completed_at: Time.zone.local(2026, 10, day, 10))
      end
    end
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_select "section#assigned_exercises h2", text: I18n.t("#{scope}.assignments.title_one", material: "mathématiques")
    assert_select "li#assignment_#{assignment.public_id}" do
      assert_select "a[href='#{classroom_assignment_path(@classroom.public_id, assignment.public_id)}']", text: /La méiose/
      assert_select "a > span.min-w-0 > span.text-mute", text: /Fixation · pour jeu\. 8 oct\./
      assert_select "span", text: "7 en retard"
    end
    assert_progress assignment, 18, 25
    assert_no_match(/18 faits, dont|pas encore faits|Pas encore lisible|Badges de la classe|role="progressbar"/, response.body)
  end

  test "sans échéance échue, la ligne ne dit jamais « en retard », et l'équipe la lit aussi" do
    exercise = create_exercise(title: "Les gamètes")
    assignment = create_assignment(classroom: @classroom, assignable: exercise, by: @teacher)
    on_time = create_assignment(classroom: @classroom, assignable: create_exercise(title: "À l'heure"), by: @teacher,
                                due_on: Date.current + 3)
    student = create_student(classroom: @classroom)
    create_exercise_session(student:, exercise:, status: "completed", classroom_assignment: assignment)
    create_student(classroom: @classroom)
    sign_in_as create_team_member

    get classroom_path(@classroom.public_id)

    assert_select "li#assignment_#{assignment.public_id}", text: /sans date limite/
    assert_progress assignment, 1, 2
    assert_progress on_time, 0, 2
    assert_no_match(/en retard/, response.body)
  end

  # A completed copy with an answer gets the medal closing records (record_medal); blank: a copy without any answer, none.
  def hand_in(assignment, score_percent, student: create_student(classroom: @classroom), blank: false, **attributes)
    create_exercise_session(student:, exercise: Orm::Exercise.find(assignment.assignable_id), status: "completed",
                            score_percent:, classroom_assignment: assignment, **attributes)
      .tap { record_medal(it) if !blank && it.status == "completed" }
  end

  # medailles-par-sessions : une médaille montée hors du devoir (fait seul) réécrit sa session ; la liste lit la copie du devoir.
  test "la liste de classe lit la médaille de la copie du devoir quand l'élève a monté sa médaille en faisant l'exercice seul" do
    assignment = create_assignment(classroom: @classroom, assignable: create_exercise, by: @teacher)
    student = create_student(classroom: @classroom, first_name: "Awa", last_name: "Kone")
    copy = hand_in(assignment, 72, student:)
    create_attempt(session: copy)
    solo = create_exercise_session(student:, exercise: copy.exercise, status: "completed", score_percent: 100, classroom_assignment: nil)
    Orm::ExerciseBadge.where(student_id: student.id, exercise_id: copy.exercise_id).update_all(exercise_session_id: solo.id, level: "diamond")
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    # UDR accueil-enseignant-actions §3.6 : la ligne n'a plus de médaille ; le filtre la lit toujours.
    get classroom_path(@classroom.public_id, badge: "silver")

    assert_equal [ "student_#{student.public_id}" ], roster_students
    get classroom_path(@classroom.public_id, badge: "diamond")

    assert_empty roster_students
  end

  # ADR-0079 §4.1 : une remédiation sur l'exercice assigné, c'est faire cet exercice ; hors de l'assignation, elle ne compte pas.
  test "PRD : une remédiation sur l'assignation compte ; une autre classe, une remédiation hors de l'assignation, une session commencée, un élève parti ou anonymisé ne comptent pas" do
    exercise = create_exercise
    assignment = create_assignment(classroom: @classroom, assignable: exercise, by: @teacher)
    present = create_student(classroom: @classroom)
    hand_in(assignment, 50, student: present)
    other = create_student(classroom: @classroom)
    hand_in(create_assignment(classroom: create_classroom(school: @school), assignable: exercise), 100, student: other)
    hand_in(create_assignment(classroom: @classroom, assignable: create_exercise(essential: exercise.essential)), 100, student: other)
    create_exercise_session(student: other, exercise:, status: "completed", score_percent: 100,
                            gap: create_gap(student: other, essential: exercise.essential))
    create_exercise_session(student: other, exercise:, classroom_assignment: assignment)
    remediated = create_student(classroom: @classroom)
    hand_in(assignment, 100, student: remediated, gap: create_gap(student: remediated, essential: exercise.essential))
    gone = hand_in(assignment, 100).student
    Orm::ClassroomStudent.where(student: gone).update_all(left_at: Time.current)
    hand_in(assignment, 100).student.update_columns(anonymized_at: Time.current)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_progress assignment, 2, 3
  end

  test "une classe sans élève présent : « 0 / 0 faits », sans erreur" do
    assignment = create_assignment(classroom: @classroom, assignable: create_exercise, by: @teacher)
    gone = hand_in(assignment, 100).student
    Orm::ClassroomStudent.where(student: gone).update_all(left_at: Time.current)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_response :success
    assert_progress assignment, 0, 0
  end

  test "sans les comptes (hors FollowAssignmentPolicy), la ligne n'a ni « faits », ni lien vers le suivi" do
    row = Queries::Classroom::ClassroomOverviewQuery::AssignmentRow.new(
      public_id: "a1", exercise_title: "La méiose", material_name: "SVT", material_category: "science", due_on: nil,
      counts: nil, comprehension: nil, exercise_type: "fixation", material_slug: "svt"
    )

    html = ApplicationController.render(partial: "classroom/classrooms/assignments",
                                        locals: { classroom: @classroom, assignments: [ row ] })

    assert_includes html, "La méiose"
    assert_includes html, I18n.t("#{scope}.assignments.title_one", material: "SVT")
    assert_no_match(/faits|en retard|classroom_assignment|\/assignments\//, html)
    assert_no_match(/<a [^>]*href/, html)
  end

  test "le nombre de requêtes de la page ne dépend pas du nombre d'exercices assignés" do
    exercise = create_exercise
    students = Array.new(3) { create_student(classroom: @classroom) }
    first = create_assignment(classroom: @classroom, assignable: exercise, by: @teacher)
    students.each { hand_in(first, 80, student: it) }
    sign_in_as @teacher
    get classroom_path(@classroom.public_id)

    one = count_queries { get classroom_path(@classroom.public_id) }
    2.times do
      assignment = create_assignment(classroom: @classroom, assignable: create_exercise(essential: exercise.essential), by: @teacher)
      students.each { hand_in(assignment, 60, student: it) }
    end
    three = count_queries { get classroom_path(@classroom.public_id) }

    assert_select "#assigned_exercises li[id^=assignment_]", 3
    assert_equal one, three
  end

  def count_queries(&)
    count = 0
    counter = ->(*, payload) { count += 1 unless payload[:name] == "SCHEMA" }
    ActiveSupport::Notifications.subscribed(counter, "sql.active_record", &)
    count
  end

  test "aucun exercice assigné : la section « Devoirs » est masquée, jamais vide" do
    create_student(classroom: @classroom)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "#assigned_exercises, #assigned_exercises_empty", 0
    assert_select "#classroom_roster", 1
  end

  # Seul l'enseignant assigne : l'équipe voit la page, pas le bouton.
  test "aucun exercice assigné : l'équipe voit la classe sans section « Devoirs »" do
    sign_in_as create_team_member

    get classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "#assigned_exercises, #assigned_exercises_empty", 0
    assert_select "#classroom_link", 1
  end

  # UDR enseignant sans répétition : les cours s'ouvrent depuis les niveaux de l'accueil et l'onglet Cours, plus depuis la classe.
  test "la page n'a plus de bloc « Fiches de cours », même avec des cours publiés du niveau" do
    svt = create_material(name: "SVT", category: "science")
    level = create_level(name: "Tle")
    classroom = create_classroom(school: @school, level:, series: create_series(name: "D"))
    teacher = create_teacher(school: @school, material: svt, classrooms: [ classroom ])
    genetics = create_course(level:, material: svt, name: "Génétique et évolution")
    create_essential(course: genetics)
    sign_in_as teacher

    get classroom_path(classroom.public_id)

    assert_response :success
    assert_select "#classroom_courses, #classroom_courses_empty, [id^=classroom_course_]", 0
    assert_no_match(/Fiches de cours|Génétique et évolution/, response.body)
  end

  # CA-8 (UDR-0077 §3.4) : exercices assignés (3 puis « Voir plus »), fiches à revoir, élèves — dans cet ordre.
  test "CA-8 : l'ordre de la page — quatre devoirs dont trois visibles, puis les élèves" do
    4.times { create_assignment(classroom: @classroom, assignable: create_exercise, by: @teacher) }
    create_student(classroom: @classroom)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_equal %w[assigned_exercises classroom_roster], css_select("#assigned_exercises, #classroom_roster").map { it["id"] }
    assert_select "section#assigned_exercises [data-controller=reveal]" do
      assert_select "li[id^='assignment_'][data-reveal-target=item]", 4
      assert_select "li[id^='assignment_'][hidden]", 1
      assert_select "button[data-reveal-target=button]", text: I18n.t("shared.screens.more", count: 1)
    end
  end

  # Porteur 2026-12-05 : classe sans élève = un seul menu ⋮ (celui de l'en-tête), qui porte « Changer le lien ».
  test "classe sans élève : un seul menu ⋮, celui de l'en-tête, avec « Changer le lien »" do
    classroom = create_classroom(school: @school, name: "Vide 1")
    teacher = create_teacher(school: @school, classrooms: [ classroom ])
    sign_in_as teacher

    get classroom_path(classroom.public_id)

    assert_select "[aria-haspopup=menu]", 1
    assert_select "[role=menuitem][aria-controls='change-classroom-link']", text: /#{Regexp.escape(I18n.t("classroom.classrooms.link.change"))}/
    assert_select "#classroom_link button[aria-haspopup=menu]", 0
    assert_select "#classroom_link"
  end

  # Porteur 2026-12-05 : sans matière déclarée, une seule ligne mène au profil, pas un écran vide.
  test "enseignant sans matière déclarée : une ligne « Déclare ta matière » vers son profil, aucun devoir" do
    classroom = create_classroom(school: @school, name: "Sans matière 1")
    teacher = create_teacher(school: @school, material: nil, classrooms: [ classroom ])
    Orm::TeacherSchoolMaterial.where(teacher_id: teacher.id).delete_all
    create_student(classroom:)
    create_assignment(classroom:, assignable: create_exercise(title: "Un devoir caché"), by: @teacher)
    sign_in_as teacher

    get classroom_path(classroom.public_id)

    assert_select "#assigned_exercises a[href='#{profile_materials_path}']", text: /#{Regexp.escape(I18n.t("classroom.classrooms.show.declare_material"))}/
    assert_no_match(/Un devoir caché/, response.body)
  end

  # EPM-18 : tous deux voient les exercices assignés de l'autre, avec leur matière.
  # UDR classe-enseignant-wave §3.1 (porteur, 2026-12-05) : dans sa classe, l'enseignant ne voit que les devoirs de ses matières.
  test "UDR classe-enseignant-wave : un enseignant de maths ne voit pas le devoir de français de son collègue ; l'équipe voit les deux" do
    francais = create_material(name: "Français", category: "literature")
    owner = create_teacher(school: @school, material: francais, classrooms: [ @classroom ])
    create_assignment(classroom: @classroom, assignable: create_exercise(title: "Les tissus",
                      essential: create_essential(course: create_course(material: francais))), by: owner)
    create_assignment(classroom: @classroom, assignable: create_exercise(title: "Les limites"), by: @teacher)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_select "#assigned_exercises", text: /Les limites/
    assert_select "#assigned_exercises h2", text: I18n.t("#{scope}.assignments.title_one", material: "mathématiques")
    assert_no_match(/Les tissus/, response.body)

    sign_in_as owner
    get classroom_path(@classroom.public_id)

    assert_select "#assigned_exercises", text: /Les tissus/
    assert_no_match(/Les limites/, response.body)

    sign_in_as create_team_member
    get classroom_path(@classroom.public_id)

    assert_select "#assigned_exercises h2", text: I18n.t("#{scope}.assignments.title")
    assert_select "#assigned_exercises", text: /Les tissus/
    assert_select "#assigned_exercises", text: /Les limites/
  end

  test "UDR classe-enseignant-wave : le devoir d'un collègue d'une autre matière ne compte pas dans les retards de l'élève" do
    francais = create_material(name: "Français", category: "literature")
    owner = create_teacher(school: @school, material: francais, classrooms: [ @classroom ])
    other = create_exercise(essential: create_essential(course: create_course(material: francais)))
    travel_to(Time.zone.local(2026, 10, 5, 9)) { create_assignment(classroom: @classroom, assignable: other, by: owner, due_on: Date.new(2026, 10, 8)) }
    student = create_student(classroom: @classroom)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_select "#student_#{student.public_id}", text: /devoir en retard|En retard/, count: 0
    assert_select "a#classroom_roster_badge_late", 0
  end

  test "la direction de l'établissement reçoit 403, sans nom ni identifiant d'élève, ni badges ni cercle (UDR-0052)" do
    student = create_student(classroom: @classroom, first_name: "Awa", last_name: "Bamba")
    assignment = create_assignment(classroom: @classroom, assignable: create_exercise, by: @teacher)
    5.times { hand_in(assignment, 90) }
    hand_in(assignment, 40, student:)
    sign_in_as create_school_admin(school: @school)

    get classroom_path(@classroom.public_id)

    assert_response :forbidden
    assert_no_match(/Bamba|#{student.public_id}|Badges de la classe|Pas encore lisible|Acquis · /, response.body)
    assert_select "h2", text: "Compréhension", count: 0
    assert_select "#assigned_exercises, #assignment_#{assignment.public_id}", 0
  end

  test "non-régression CS#B8 : la page répond 200 avec un exercice assigné" do
    create_assignment(classroom: @classroom, assignable: create_exercise, by: @teacher)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "#assigned_courses, #assigned_courses_empty", 0
    assert_no_match(/Aucun cours assigné/, response.body)
  end

  test "l'équipe ouvre toute classe, avec la liste des élèves, et revient à la fiche de l'établissement (FU-07)" do
    student = create_student(classroom: @classroom, first_name: "Awa", last_name: "Bamba")
    sign_in_as create_team_member

    get classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "title", text: "6ème 1 · Équipe · Lnclass"
    assert_select "a#inner_back[href='#{school_path(@school.public_id)}']"
    assert_select "a#inner_back[href='#{teacher_home_path}']", 0
    assert_select "#classroom_link", 1
    assert_select "#student_#{student.public_id}", text: /Awa Bamba/
  end

  test "FU-48 : « Chercher un élève » ne garde que les élèves de la classe dont le nom correspond" do
    awa = create_student(classroom: @classroom, first_name: "Awa", last_name: "Bamba")
    koffi = create_student(classroom: @classroom, first_name: "Koffi", last_name: "Yao")
    other = create_student(classroom: create_classroom(school: @school), first_name: "Awa", last_name: "Ailleurs")
    sign_in_as @teacher

    get classroom_path(@classroom.public_id, q: "awa")

    assert_response :success
    assert_select "#classroom_roster_title", text: /\A\s*#{I18n.t("#{scope}.roster.title", count: 2)}/
    assert_select "input[name=q][value=awa]"
    assert_select "#classroom_roster_list [aria-live=polite]", text: I18n.t("#{scope}.roster.count", count: 1)
    assert_select "#student_#{awa.public_id}", 1
    assert_select "#student_#{koffi.public_id}", 0
    assert_select "#student_#{other.public_id}", 0
  end

  # Chantier politique-cache, lot E6 (ADR-0067) : les icônes des lignes sont dessinées une fois, dans le frame
  # « classroom_roster_list » qu'une recherche remplace seul.
  test "the roster takes its icons from symbols drawn once, in its frame, on the page and in a search" do
    create_student(classroom: @classroom, first_name: "Awa", last_name: "Bamba")
    create_student(classroom: @classroom, first_name: "Koffi", last_name: "Yao")
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)
    assert_icons_drawn_once "turbo-frame#classroom_roster_list"

    get classroom_path(@classroom.public_id, q: "awa"), headers: { "Turbo-Frame" => "classroom_roster_list" }
    assert_icons_drawn_once "turbo-frame#classroom_roster_list"
  end

  test "FU-48 : une recherche sans résultat le dit et propose d'effacer la recherche" do
    create_student(classroom: @classroom, first_name: "Awa", last_name: "Bamba")
    sign_in_as @teacher

    get classroom_path(@classroom.public_id, q: "zzz")

    assert_response :success
    assert_select "#classroom_roster_list" do
      assert_select "[aria-live=polite]", text: I18n.t("#{scope}.roster.no_match")
      assert_select "li", 0
      assert_select "a[href='#{classroom_path(@classroom.public_id)}'][data-turbo-frame=_top]",
                    text: I18n.t("#{scope}.roster.clear_search")
    end
  end

  # accueil-enseignant-actions §3.5 : le code de la classe n'est plus sur la carte de l'accueil, il est ici, copiable.
  test "CA-7 : la page de classe affiche le code de la classe avec son bouton « Copier »" do
    code = Entities::Classroom::JoinCode.display(@classroom.reload.join_code)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "#classroom_link #classroom_code" do
      assert_select "p", text: "Code de la classe"
      assert_select "p.select-all", text: code
      assert_select "[data-clipboard-text-value='#{@classroom.join_code.upcase}'] button", text: "Copier"
    end
    assert_select "#classroom_link" do
      assert_select "#classroom_link_label", text: "Inscrire vos élèves"
      assert_select "p", text: "Ils s'inscrivent avec le lien, classe déjà choisie."
      assert_select "form[action=?][method=post][target=_blank] button#classroom_whatsapp_share", classroom_link_shares_path(@classroom.public_id),
                    text: "Partager sur WhatsApp"
      assert_select "[data-clipboard-text-value='#{join_classroom_url(@classroom.reload.link_token)}'] button", text: "Copier le lien"
    end
  end

  test "CA-B7 : un enseignant d'une autre classe n'a ni la page ni le code" do
    code = Entities::Classroom::JoinCode.display(@classroom.reload.join_code)
    sign_in_as create_teacher(school: @school)

    get classroom_path(@classroom.public_id)

    assert_response :forbidden
    assert_select "#classroom_code", 0
    assert_no_match code, response.body
  end

  test "CA-7 : après « Changer le lien », le bloc rendu porte le nouveau code" do
    old_code = Entities::Classroom::JoinCode.display(@classroom.reload.join_code)
    sign_in_as @teacher

    patch classroom_link_path(@classroom.public_id), as: :turbo_stream

    new_code = Entities::Classroom::JoinCode.display(@classroom.reload.join_code)
    assert_not_equal old_code, new_code
    assert_select "turbo-stream[action=replace][target=classroom_link] template" do
      assert_select "#classroom_code p.select-all", text: new_code
    end
    assert_no_match old_code, response.body
  end

  test "une classe vide garde l'inscription en tête, sans menu « Inscrire » ni liste" do
    classroom = create_classroom(school: @school)
    Orm::TeacherClassroom.create!(teacher: @teacher, classroom:)
    sign_in_as @teacher

    get classroom_path(classroom.public_id)

    assert_response :success
    assert_select "#classroom_screen > #classroom_link", 1
    assert_select "dialog#classroom-invite", 0
    assert_select "[aria-controls=classroom-invite]", 0
    assert_select "#assigned_courses_empty, #assigned_exercises", 0
    assert_select "#classroom_roster, #classroom-roster-search, #classroom_roster_list", 0
  end

  # IL-13 (ADR-0085 §4.4) et maquette 10 : les nouveaux restent en tête et comptés dans le titre de la liste ; la ligne n'a plus
  # de pastille « Nouveau » ni de voie d'arrivée.
  test "IL-13 : les nouveaux en tête et comptés dans le titre, sans « Nouveau » ni voie d'arrivée sur la ligne" do
    awa = create_student(classroom: @classroom, first_name: "Awa", last_name: "Bamba", joined_via: "link", joined_at: 10.days.ago)
    koffi = create_student(classroom: @classroom, first_name: "Koffi", last_name: "Yao", joined_via: "standard", joined_at: 2.days.ago)
    ali = create_student(classroom: @classroom, first_name: "Ali", last_name: "Cissé", joined_via: "code", joined_at: 1.year.ago)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_select "h2#classroom_roster_title[tabindex='-1']",
                  text: "#{I18n.t("#{scope}.roster.title", count: 3)} · #{I18n.t("#{scope}.roster.new_count", count: 1)}"
    assert_select "h2#classroom_roster_title[data-controller]", 0
    assert_equal [ koffi, awa, ali ].map { "student_#{it.public_id}" }, css_select("#classroom_roster_list li[id]").map { it["id"] }
    assert_select "#classroom_roster_list", text: /Nouveau|Inscrit seul|Par le lien/, count: 0
  end

  test "IL-13 : sans nouvel arrivé, le titre n'a pas de pastille" do
    create_student(classroom: @classroom, joined_at: 8.days.ago)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_select "h2#classroom_roster_title", text: I18n.t("#{scope}.roster.title", count: 1)
    assert_select "h2#classroom_roster_title", text: /nouveau/, count: 0
  end

  # rapports-de-classe (memo Q4, UDR-0108 §3.2) : « Retirer de la classe » a quitté la ligne pour la fiche de l'élève.
  test "Q4 : aucune ligne n'a de menu ⋮ ni de fenêtre de retrait, pour l'enseignant comme pour l'équipe" do
    koffi = create_student(classroom: @classroom, first_name: "Koffi", last_name: "Yao")

    [ @teacher, create_team_member ].each do |reader|
      sign_in_as reader
      get classroom_path(@classroom.public_id)

      assert_select "#student_#{koffi.public_id} a[href='#{classroom_student_path(@classroom.public_id, koffi.public_id)}']"
      assert_select "dialog#remove-student-#{koffi.public_id}, #student-actions-#{koffi.public_id}", 0
      sign_out
    end
  end

  # rapports-de-classe, Lot B (CL-15 ; ADR-0097 §4.7, UDR-0108 §3.3, §3.4) : trente élèves, puis « Voir les suivants ».
  def roster_of(count)
    Array.new(count) { |index| create_student(classroom: @classroom, first_name: format("N%02d", index), last_name: "Élève", joined_at: 1.month.ago) }
  end

  test "CL-15 : 11 élèves, la liste en montre 3 et « Voir plus (8) » révèle les autres sans requête" do
    roster_of(11)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_select "#classroom_roster_list li[id^=student_]", 11
    assert_select "#classroom_roster_list li[id^=student_][hidden]", 8
    assert_select "#classroom_roster_list [data-controller=reveal] button[data-action='reveal#more']", text: I18n.t("shared.screens.more", count: 8)
    assert_select "#classroom_roster_more", 0
  end

  test "CL-15 : la recherche garde le filtre ; le formulaire ne transmet pas de page" do
    roster_of(11)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id, q: "élève")

    assert_select "#classroom_roster_list li[id^=student_]", 11
    assert_select "form#classroom-roster-search input[name=page]", 0
  end

  # CA-I2 (UDR enseignant §3.2, §3.5) : « Tous · Bronze · Argent · Or · Diamant · Pas encore », paramètre `badge=`.
  def roster_students(selector = "#classroom_roster_list li[id^=student_]") = css_select(selector).map { it["id"] }

  test "CA-8 : la ligne d'un élève ne dit que son nom et son état ; les en retard d'abord, deux chiffres au-dessus" do
    due = Date.new(2026, 10, 8)
    exercises = Array.new(3) do |index|
      travel_to(Time.zone.local(2026, 10, 5, 9)) do
        create_assignment(classroom: @classroom, assignable: create_exercise(title: "Ex #{index}"), by: @teacher, due_on: due)
      end
    end
    late = create_student(classroom: @classroom, first_name: "Aya", last_name: "Kouadio")
    hand_in(exercises[0], 90, student: late, completed_at: Time.zone.local(2026, 10, 7, 10))
    waiting = create_student(classroom: @classroom, first_name: "Yann", last_name: "Gbagbo")
    up_to_date = create_student(classroom: @classroom, first_name: "Ange", last_name: "Aka")
    exercises.each { hand_in(it, 80, student: up_to_date, completed_at: Time.zone.local(2026, 10, 7, 10)) }
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    # UDR classe-enseignant-wave §3.4 : le compteur est devenu des filtres chiffrés.
    assert_select "a#classroom_roster_badge_late", text: /#{I18n.t("#{scope}.roster.late")}\s*2/
    assert_select "a#classroom_roster_badge_up_to_date", text: /#{I18n.t("#{scope}.roster.up_to_date")}\s*1/
    assert_equal [ late, waiting ].map { "student_#{it.public_id}" }.sort, roster_students.first(2).sort
    assert_equal "student_#{up_to_date.public_id}", roster_students.last
    assert_select "#student_#{late.public_id}", text: /2 devoirs en retard.*En retard/m
    assert_select "#student_#{waiting.public_id}", text: /3 devoirs en retard.*En retard/m
    assert_select "#student_#{up_to_date.public_id}", text: /À jour/
    assert_select "#student_#{up_to_date.public_id}", text: /en retard/, count: 0
    assert_no_match(/faits sur|Pas encore/, css_select("#classroom_roster_group ul").text)

    get classroom_path(@classroom.public_id, state: "late")

    assert_equal [ late, waiting ].map { "student_#{it.public_id}" }.sort, roster_students.sort
    assert_select "a#classroom_roster_badge_late[aria-current=true]"

    get classroom_path(@classroom.public_id, state: "up_to_date")

    assert_equal [ "student_#{up_to_date.public_id}" ], roster_students
  end

  test "CA-8 : sans exercice assigné, ni chiffres ni état ; sans retard, seulement « à jour »" do
    student = create_student(classroom: @classroom)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_select "a#classroom_roster_badge_late, a#classroom_roster_badge_up_to_date", 0
    assert_select "#student_#{student.public_id}", text: /En retard|À jour/, count: 0

    hand_in(create_assignment(classroom: @classroom, assignable: create_exercise, by: @teacher, due_on: Date.current + 2), 90, student:)
    get classroom_path(@classroom.public_id)

    assert_select "a#classroom_roster_badge_late", text: /En retard\s*0/
    assert_select "a#classroom_roster_badge_up_to_date", text: /À jour\s*1/
    assert_select "#student_#{student.public_id}", text: /À jour/
  end

  test "CA-I2 : un filtre par badge, un lien par puce ; « Tous » est la puce courante par défaut" do
    assignment = create_assignment(classroom: @classroom, assignable: create_exercise, by: @teacher)
    gold = hand_in(assignment, 95).student
    silver = hand_in(assignment, 75).student
    waiting = create_student(classroom: @classroom)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_select "nav#classroom_roster_badges[aria-label=?]", I18n.t("#{scope}.roster.badges_label") do
      assert_select "a", 8
      assert_equal [ "Tous 3", "En retard 0", "À jour 3", "Pas encore 1", "Bronze", "Argent", "Or", "Diamant" ],
                   css_select("nav#classroom_roster_badges a").map { it.text.squish }
      assert_select "a#classroom_roster_badge_all[href='#{classroom_path(@classroom.public_id, anchor: 'classroom_roster')}'][aria-current=true]"
      assert_select "a#classroom_roster_badge_late[href='#{classroom_path(@classroom.public_id, state: 'late', anchor: 'classroom_roster')}']"
      %w[bronze silver gold diamond none].each do |key|
        assert_select "a#classroom_roster_badge_#{key}[href='#{classroom_path(@classroom.public_id, badge: key, anchor: 'classroom_roster')}']" \
                      "[data-turbo-action=advance]"
        assert_select "a#classroom_roster_badge_#{key}[aria-current]", 0
      end
      assert_select "a[aria-current=true]", 1
    end
    assert_equal [ gold, silver, waiting ].map { "student_#{it.public_id}" }.sort, roster_students.sort
  end

  test "CA-I2 : le filtre « Or » ne montre que les élèves Or ; « Pas encore », ceux sans médaille (rien fait ou copies vides) ; un filtre vide le dit" do
    assignment = create_assignment(classroom: @classroom, assignable: create_exercise, by: @teacher)
    gold = hand_in(assignment, 95).student
    hand_in(assignment, 75)
    low = hand_in(assignment, 30).student
    waiting = create_student(classroom: @classroom)
    blank = hand_in(assignment, 0, blank: true).student
    sign_in_as @teacher

    get classroom_path(@classroom.public_id, badge: "gold")

    assert_equal [ "student_#{gold.public_id}" ], roster_students
    assert_select "a#classroom_roster_badge_gold[aria-current=true]"
    assert_select "a#classroom_roster_badge_all[aria-current]", 0
    assert_select "#classroom_roster_count", text: I18n.t("#{scope}.roster.count", count: 1)

    get classroom_path(@classroom.public_id, badge: "none")

    # PRD §3 : des copies vides seulement, c'est « Pas encore » aussi, note comprise.
    assert_equal [ waiting, blank ].map { "student_#{it.public_id}" }.sort, roster_students.sort

    get classroom_path(@classroom.public_id, badge: "bronze")

    assert_includes roster_students, "student_#{low.public_id}"
    assert_not_includes roster_students, "student_#{blank.public_id}"

    get classroom_path(@classroom.public_id, badge: "diamond")

    assert_empty roster_students
    assert_select "#classroom_roster_count", text: I18n.t("#{scope}.roster.empty_filter")

    get classroom_path(@classroom.public_id, badge: "platine")

    assert_equal 5, roster_students.size
    assert_select "a#classroom_roster_badge_all[aria-current=true]"
  end

  test "CA-I2 : la recherche se combine au filtre ; la page et la recherche gardent le badge" do
    assignment = create_assignment(classroom: @classroom, assignable: create_exercise, by: @teacher)
    awa = hand_in(assignment, 95, student: create_student(classroom: @classroom, first_name: "Awa")).student
    hand_in(assignment, 95, student: create_student(classroom: @classroom, first_name: "Koffi"))
    hand_in(assignment, 75, student: create_student(classroom: @classroom, first_name: "Awa", last_name: "Argent"))
    sign_in_as @teacher

    get classroom_path(@classroom.public_id, badge: "gold", q: "awa")

    assert_equal [ "student_#{awa.public_id}" ], roster_students
    assert_select "form#classroom-roster-search input[type=hidden][name=badge][value=gold]", 1
    assert_select "a#classroom_roster_badge_silver[href='#{classroom_path(@classroom.public_id, q: 'awa', badge: 'silver', anchor: 'classroom_roster')}']"

    get classroom_path(@classroom.public_id)

    assert_select "form#classroom-roster-search input[name=badge]", 0
  end





  test "un élève, même de cette classe, reçoit 403 sans le code ni la liste" do
    student = create_student(classroom: @classroom, first_name: "Awa", last_name: "Bamba")
    create_student(classroom: @classroom, first_name: "Koffi", last_name: "Yao")
    hand_in(create_assignment(classroom: @classroom, assignable: create_exercise, by: @teacher), 90, student:)
    sign_in_as student

    get classroom_path(@classroom.public_id)

    assert_response :forbidden
    assert_no_match(/kfm37|Koffi|Yao|Badges de la classe|Pas encore lisible/i, response.body)
  end

  test "une classe inconnue répond 404" do
    sign_in_as @teacher

    get classroom_path("inconnue")

    assert_response :not_found
  end

  test "sans connexion, la page renvoie à la connexion" do
    get classroom_path(@classroom.public_id)

    assert_redirected_to new_session_path
  end

  # UDR médailles, E-002 : la ligne d'élève ne porte ni « Fait seul », ni « Dernier score », ni lien « Voir le résultat » (ils sont sur la fiche).
  test "la ligne d'élève n'a plus « Fait seul (7 j) », « Dernier score » ni note : « faits sur » et la médaille" do
    exercise = create_exercise
    assignment = create_assignment(classroom: @classroom, assignable: exercise, by: @teacher)
    awa = create_student(classroom: @classroom, first_name: "Awa", last_name: "Bamba")
    create_exercise_session(student: awa, status: "completed", started_at: 3.days.ago, completed_at: 3.days.ago)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id, q: "a")

    assert_select "#student_#{awa.public_id}"
    assert_select "#self_practice_heading, #self_practice_#{awa.public_id}", 0
    assert_select "#classroom_roster_list", text: /Fait seul|Dernier score|Voir le résultat|Moyenne|\d+\/20|\d+ %/, count: 0
    assert_progress assignment, 0, 1
  end

  test "les fiches à revoir se disent en médailles, sans « /20 »" do
    assert_no_match(%r{/20|\d+ ?%}, I18n.t("#{scope}.gaps.subtitle"))
  end

  # AS-17, UDR-0121 §3.1, ADR-0101 §4.4 : le bloc « Fiches à revoir » de la page de classe.
  def gaps_tl(key, **) = I18n.t("#{scope}.wave_gaps.#{key}", **)

  def gap_on(essential, student)
    source_session = create_exercise_session(student:, exercise: create_exercise(essential:, questions: 1), status: "completed",
                                             score_percent: 30)
    create_gap(student:, essential:, source_session:)
  end

  def class_with_gaps
    maths = @material
    course = create_course(level: @classroom.level, material: maths, name: "Géométrie")
    thales = create_essential(course:, name: "Théorème de Thalès")
    physics = create_essential(course: create_course(level: @classroom.level, name: "Optique"), name: "Lentilles")
    awa = create_student(classroom: @classroom, first_name: "Awa", last_name: "Bamba")
    bintou = create_student(classroom: @classroom, first_name: "Bintou", last_name: "Diallo")
    [ awa, bintou ].each { gap_on(thales, it) }
    gap_on(physics, awa)
    [ course, thales ]
  end

  test "fiches à revoir : l'enseignant voit la fiche de sa matière et son nombre d'élèves, entre exercices et élèves" do
    course, thales = class_with_gaps
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "#classroom_gaps h2", text: gaps_tl("title")
    assert_select "#classroom_gaps[data-turbo-prefetch=false] li", 1
    assert_select "#classroom_gaps li a[href='#{classroom_course_path(@classroom.public_id, course.slug, anchor: "notion-#{thales.slug}")}']",
                  text: /Théorème de Thalès/
    assert_select "#classroom_gaps li", text: /#{gaps_tl("students", count: 2)}/
    assert_select "#classroom_gaps", text: /Lentilles/, count: 0
    assert_match(/id="classroom_gaps".*id="classroom_roster"/m, response.body)
  end

  test "fiches à revoir : l'équipe voit toutes les matières" do
    class_with_gaps
    sign_in_as create_team_member

    get classroom_path(@classroom.public_id)

    assert_select "#classroom_gaps li", 2
    assert_select "#classroom_gaps li", text: /Lentilles.*#{gaps_tl("students", count: 1)}/m
  end

  test "fiches à revoir : trois lignes, puis « Voir plus » qui révèle la suite sans requête" do
    course = create_course(level: @classroom.level, material: @material)
    students = 4.times.map { create_student(classroom: @classroom) }
    { "Une" => 1, "Quatre" => 4, "Deux" => 2, "Trois" => 3 }.each do |name, count|
      essential = create_essential(course:, name:)
      students.first(count).each { gap_on(essential, it) }
    end
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_select "#classroom_gaps [data-controller=reveal]" do
      assert_equal %w[Quatre Trois Deux Une], css_select("#classroom_gaps li a span.font-medium").map { it.text.strip }
      assert_select "li:not([hidden])", 3
      assert_select "li[hidden]", 1
      assert_select "li[hidden]", text: /Une/
      assert_select "button[data-action='reveal#more']"
    end
  end

  test "fiches à revoir : aucun bloc sans fiche à revoir" do
    create_student(classroom: @classroom)
    sign_in_as @teacher

    get classroom_path(@classroom.public_id)

    assert_response :success
    assert_select "#classroom_gaps", 0
  end
end
