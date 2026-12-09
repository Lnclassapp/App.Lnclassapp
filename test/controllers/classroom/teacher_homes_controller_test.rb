require "test_helper"

# TR-05, TR-02 (UDR-0026): the teacher home. The old feed raised NameError as soon as the teacher had a classroom, a
# teacher without a school bounced between / and /teachers/classrooms, and a « Prepa » amount in FCFA sat on a dead block.
# RE-13, RE-16 to RE-18, RE-28 (UDR-0069): « Cours » (one bubble per level taught).
# Lot G (UDR enseignant §3.3, CA-G1 to CA-G9, CA-L1, CA-B8): band, class cards, week and history.
class Classroom::TeacherHomesControllerTest < ActionDispatch::IntegrationTest
  setup do
    @school = create_school(name: "Lycée Classique d'Abidjan")
    @svt = create_material(name: "SVT", category: "science")
    @tle = create_level(name: "Tle")
    @classroom = create_classroom(school: @school, level: @tle, name: "Tle D 1")
    @teacher = create_teacher(school: @school, material: @svt, classrooms: [ @classroom ], first_name: "Yao")
  end

  # The table holds due_on 1 to 7 days after the day of assignment: assigned the day before its due date.
  def due(days) = { due_on: Date.current + days, assigned_at: (Date.current + days - 1).in_time_zone.change(hour: 12) }
  def tl(key, **) = I18n.t("classroom.teacher_homes.#{key}", **)
  def including(text) = /#{Regexp.escape(text)}/
  def illustration(file) = ActionController::Base.helpers.image_path("subjects/#{file}.svg")
  def bubble_ids = css_select("#teacher_home_course_levels li a").map { it["id"] }

  # Koffi (RE-13): Maths in 3ème 1, 3ème 2, 1ère A and Tle D, and an archived 4ème.
  def maths_teacher
    third, fourth, first = { "3ème" => 4, "4ème" => 3, "1ère" => 6 }.map { |name, position| create_level(name:, position:) }
    classrooms = [ create_classroom(school: @school, level: @tle, series: create_series(name: "D"), name: "Tle D 2"),
                   create_classroom(school: @school, level: third, name: "3ème 2"),
                   create_classroom(school: @school, level: first, series: create_series(name: "A"), name: "1ère A 1"),
                   create_classroom(school: @school, level: third, name: "3ème 1"),
                   create_classroom(school: @school, level: fourth, name: "4ème 1", status: "archived") ]
    create_teacher(school: @school, material: create_material(name: "Mathématiques"), classrooms:)
  end

  # ADR-0103 §4.6: no list in the current school: the courses and the activities invite to choose, nothing reads « de , ».
  test "a teacher without any subject in the current school is invited to choose them in Courses, and nowhere else" do
    Orm::TeacherSchoolMaterial.where(teacher_id: @teacher.id).delete_all
    sign_in_as @teacher

    get teacher_home_path

    assert_response :success
    assert_select "#teacher_home_courses_no_materials", text: including(tl("choose_materials.title"))
    assert_select "#teacher_home_courses_no_materials a[href='#{edit_profile_materials_path}'][data-turbo-frame=modal]"
    assert_select "#teacher_home_week", 0
    assert_select "#teacher_home_history", 0
    assert_select "#teacher_home_course_levels", 0
  end

  # ux-compte-enseignant, Lot A : une liste plate dans une carte blanche, la classe la plus en retard d'abord ; pilotage produit, Lot I :
  # le retard n'est plus écrit sur la ligne (il est devenu un geste d'« À faire aujourd'hui »), la valeur à droite est un chevron.
  test "Lot A: the classrooms are a flat list, the late one first; no lateness on the row, no orange, no folded <details>" do
    first = create_level(name: "1ère", position: 6)
    busy = create_classroom(school: @school, level: first, series: create_series(name: "D"), name: "1ère D")
    sixth = create_classroom(school: @school, level: create_level(name: "6ème", position: 1), name: "6ème 1")
    [ busy, sixth ].each { Orm::TeacherClassroom.create!(teacher: @teacher, classroom: it) }
    students = Array.new(3) { create_student(classroom: @classroom) }
    create_student(classroom: busy)
    create_student(classroom: sixth)
    exercise = create_exercise(essential: create_essential(course: create_course(material: @svt)))
    late = create_assignment(classroom: @classroom, assignable: exercise, by: @teacher, **due(-1))
    create_exercise_session(student: students.first, exercise:, status: "completed", classroom_assignment: late)
    2.times { create_assignment(classroom: busy, assignable: create_exercise, by: @teacher, **due(2)) }
    sign_in_as @teacher

    get teacher_home_path

    assert_select "section#teacher_home_classrooms h2#teacher_home_classrooms_title.sr-only.lg\\:not-sr-only", text: tl("to_follow.title_all")
    assert_select "#teacher_home_classrooms ul > li[id^=classroom_]", 3 do |items|
      assert_equal [ "classroom_#{@classroom.public_id}", "classroom_#{busy.public_id}", "classroom_#{sixth.public_id}" ], items.map { it["id"] }
    end
    assert_select "li#classroom_#{@classroom.public_id}" do
      assert_select "a[href='#{classroom_path(@classroom.public_id)}']", text: including("Tle D 1")
      assert_select "*", text: including("3 élèves")
      assert_select "svg"
    end
    assert_select "li#classroom_#{busy.public_id}", text: including("1 élève")
    assert_no_match(/en retard/, css_select("#teacher_home_classrooms").to_s)
    # Plus aucun orange dans « Mes classes » : le sigle est sur une teinte pastel, jamais sur l'ambre.
    assert_select "#teacher_home_classrooms .text-warning, #teacher_home_classrooms .bg-warning-soft", 0
    assert_select "#teacher_home_classrooms li span.text-mute.text-warning", 0
    assert_select "#teacher_home_classrooms li p.text-warning", 0
    assert_select "details", 0
    assert_select "#teacher_home_classrooms button[data-reveal-target=button]", 0
    assert_select "#teacher_home_classrooms li#add_classroom a[href='#{teacher_classrooms_path}']", text: tl("add_classroom_card.action")
    assert_select "#teacher_home_classrooms li#add_classroom[hidden]", 0
  end

  test "Lot A: five classrooms — three shown, « Voir plus (2) » reveals the other two and « Ajouter une classe »" do
    4.times { |index| Orm::TeacherClassroom.create!(teacher: @teacher, classroom: create_classroom(school: @school, level: @tle, name: "Tle D #{index + 2}")) }
    create_student(classroom: @classroom)
    sign_in_as @teacher

    get teacher_home_path

    assert_select "#teacher_home_classrooms [data-controller=reveal]" do
      assert_select "li[id^=classroom_]", 5
      assert_select "li[id^=classroom_][hidden]", 2
      assert_select "li#add_classroom[hidden]", 1
      assert_select "button[data-reveal-target=button]", text: "Voir plus (2)"
    end
    assert_select "li#classroom_#{@classroom.public_id}", text: including("1 élève")
  end

  test "an empty classroom with an assignment is never late: « Aucun élève »" do
    create_assignment(classroom: @classroom, assignable: create_exercise, by: @teacher, **due(-1))
    sign_in_as @teacher

    get teacher_home_path

    assert_select "li#classroom_#{@classroom.public_id}", text: including("Aucun élève")
  end

  test "CA-G1, Lot A: the band, the classrooms, the levels with « Inviter », the announcements, the history (no « Cette semaine »); no greeting, no bottom bar" do
    create_message(author: create_team_member(second_factor: false), title: "Conseil de classe", audience: "teachers")
    exercise = create_exercise(essential: create_essential(course: create_course(material: @svt)))
    assignment = create_assignment(classroom: @classroom, assignable: exercise, by: @teacher, **due(-1))
    create_assignment(classroom: @classroom, assignable: create_exercise(essential: create_essential(course: create_course(material: @svt))),
                      by: @teacher, **due(2))
    student = create_student(classroom: @classroom)
    create_student(classroom: @classroom) # who did not hand in: « À faire aujourd'hui » opens with « Relancer 1 élève »
    create_exercise_session(student:, exercise:, status: "completed", classroom_assignment: assignment, score_percent: 80)
    sign_in_as @teacher

    get teacher_home_path

    assert_select "header.teacher-band.bg-brand"
    sections = "#teacher_home_today, #teacher_home_classrooms, #teacher_home_courses, #student_home_announcements, #teacher_home_history"
    assert_equal %w[teacher_home_today teacher_home_classrooms teacher_home_courses student_home_announcements teacher_home_history],
                 css_select(sections).map { it["id"] }
    assert_select "#teacher_home_week", 0
    assert_no_match(/Cette semaine/, response.body)
    # Sur téléphone, les titres de section ne se lisent qu'aux lecteurs d'écran ; dès lg, ils sont visibles.
    %w[classrooms courses student_home_announcements history].each do |key|
      id = key.start_with?("student") ? key : "teacher_home_#{key}"
      assert_select "h2##{id}_title.sr-only.lg\\:not-sr-only"
    end
    # « À faire aujourd'hui » est la seule section dont le titre se lit à toutes les largeurs (UDR accueil enseignant §3.1).
    assert_select "h2#teacher_home_today_title:not(.sr-only)"
    assert_select "h1.sr-only"
    assert_no_match(/Bonjour, /, response.body)
    assert_select "nav.bottom-0", 0
    # Ce que l'enseignant voit : la seule « Navigation principale » est celle de la barre latérale ; aucune barre basse ni « Plus ».
    navigation = I18n.t("shared.navigation.bottom_bar.label")
    assert_select "nav[aria-label=?]", navigation, 1
    assert_select "aside nav[aria-label=?]", navigation, 1
    assert_select "button", text: I18n.t("shared.navigation.bottom_bar.more"), count: 0
  end

  # Pilotage produit, Lot I : la liste de démarrage remplace la carte « Ajoutez vos classes » (une seule porte vers la déclaration des classes) ;
  # la carte ne reste que pour un enseignant sans classe cette année qui a déjà donné un devoir (teacher_homes_guidance_test).
  test "CA-L1, CA-3: without a classroom, the getting started list carries « Choisir vos classes » and nothing else asks for them, and no list of classes" do
    @school.update!(sigle: "CSMT")
    sign_in_as create_teacher(school: @school, material: @svt)

    get teacher_home_path

    assert_response :success
    assert_select "#teacher_home_classrooms", 0
    assert_select "#add_classroom", 0
    assert_select "#teacher_home_getting_started li#getting_started_classrooms a[href='#{teacher_classrooms_path}']", text: "Choisir"
    assert_select "#teacher_home_week", 0
    assert_select "#teacher_home_history", 0
  end

  test "Lot A: the announcements to teachers are the student's card, with its cross to hide them (amends UDR-0077 §3.1)" do
    author = create_team_member(second_factor: false, first_name: "Zanzibar", last_name: "Quuxington")
    create_message(author:, title: "Conseil de classe", audience: "teachers")
    create_message(author: create_team_member(second_factor: false), title: "Pour les élèves", audience: "students")
    sign_in_as @teacher

    get teacher_home_path

    assert_select "#student_home_announcements li article h3", text: "Conseil de classe"
    # Sans nom ni logo de l'auteur.
    assert_select "#student_home_announcements", text: /Zanzibar|Quuxington/, count: 0
    assert_select "#student_home_announcements", text: including("Pour les élèves"), count: 0
    assert_select "#student_home_announcements li article form[action*='dismissal'] button"
    assert_select "#student_home_announcements a[href=?]", announcements_path, 0
  end

  test "CA-2: neither an announcement of another school, nor one to the direction, reaches the teacher's home" do
    team = create_team_member(second_factor: false)
    create_message(author: team, title: "Ailleurs", audience: "teachers", school: create_school)
    create_message(author: team, title: "Pour la direction", audience: "school_admins")
    create_message(author: team, title: "Chez nous", audience: "teachers", school: @school)
    sign_in_as @teacher

    get teacher_home_path

    assert_equal [ "Chez nous" ], css_select("#student_home_announcements li article h3").map { it.text.strip }
  end

  test "CA-2: without a readable announcement, no announcement section" do
    sign_in_as @teacher

    get teacher_home_path

    assert_select "#student_home_announcements", 0
  end

  test "Lot A: the history lists the week's exercise — full title, « classe · à rendre date », « 1/3 faits » and « 2 en retard » or none, no medal" do
    students = Array.new(3) { create_student(classroom: @classroom) }
    exercise = create_exercise(title: "Photosynthèse et respiration cellulaire des végétaux chlorophylliens", essential: create_essential(course: create_course(material: @svt)))
    assignment = create_assignment(classroom: @classroom, assignable: exercise, by: @teacher, **due(3))
    session = create_exercise_session(student: students.first, exercise:, status: "completed", classroom_assignment: assignment)
    record_medal(session)
    sign_in_as @teacher

    get teacher_home_path

    assert_select "section#teacher_home_history li#history_#{assignment.public_id}" do
      assert_select "a[href='#{classroom_assignment_path(@classroom.public_id, assignment.public_id)}']", text: including("Photosynthèse et respiration")
      assert_select ".truncate", 0
      assert_select "*", text: including("Tle D 1 · à rendre")
      assert_select "*", text: including("1/3")
      assert_select "*", text: including(tl("history.done_label", count: 1))
      assert_select "*", text: including("en retard"), count: 0
      assert_select "ul[aria-label]", 0
    end
    assert_no_match(/Médailles de la classe/, response.body)
  end

  test "Lot A: an exercise due two days ago reads « 1 en retard » in the history" do
    create_student(classroom: @classroom)
    exercise = create_exercise(essential: create_essential(course: create_course(material: @svt)))
    assignment = create_assignment(classroom: @classroom, assignable: exercise, by: @teacher, **due(-2))
    sign_in_as @teacher

    get teacher_home_path

    assert_select "#teacher_home_history li#history_#{assignment.public_id}", text: including(tl("history.late", count: 1))
  end

  test "Lot A: no exercise in the week — no history section at all, and no « Cette semaine »" do
    sign_in_as @teacher

    get teacher_home_path

    assert_select "#teacher_home_history", 0
    assert_select "#teacher_home_week", 0
    assert_no_match(/Aucun exercice à suivre/, response.body)
  end

  test "Lot A: an exercise finished long ago (past the week) is no longer on the home" do
    student = create_student(classroom: @classroom)
    exercise = create_exercise(title: "Ancien", essential: create_essential(course: create_course(material: @svt)))
    old = create_assignment(classroom: @classroom, assignable: exercise, by: @teacher, **due(-20))
    create_exercise_session(student:, exercise:, status: "completed", classroom_assignment: old, score_percent: 90)
    sign_in_as @teacher

    get teacher_home_path

    assert_select "#teacher_home_history", 0
    assert_select "li#history_#{old.public_id}", 0
  end

  test "Lot A: four exercises in the week — three shown, the fourth behind « Voir plus (1) »" do
    create_student(classroom: @classroom)
    4.times do |index|
      create_assignment(classroom: @classroom, assignable: create_exercise(essential: create_essential(course: create_course(material: @svt))),
                        by: @teacher, **due(index + 1))
    end
    sign_in_as @teacher

    get teacher_home_path

    assert_select "#teacher_home_history [data-controller=reveal]" do
      assert_select "li[data-reveal-target=item]", 4
      assert_select "li[data-reveal-target=item][hidden]", 1
      assert_select "button[data-reveal-target=button]", text: "Voir plus (1)"
    end
  end

  test "CA-G9: no view writes bg-teacher by hand; the band takes its blue from the role helper (D5)" do
    sign_in_as @teacher

    get teacher_home_path

    assert_empty Dir["#{Rails.root}/app/views/classroom/teacher_homes/*"].select { File.read(it).include?("bg-teacher") }
    assert_select "header.teacher-band.bg-brand.text-on-brand"
    assert_select "header.teacher-band.bg-teacher", 0
  end

  # RE-13 ; accueil-enseignant-actions (UDR §3.2, CA-4) : un titre visible, le nom court du niveau dans le rond, une teinte par rond.
  test "RE-13, CA-4: « Fiches de cours · Mathématiques », one bubble per level and series taught, in order, its short name on its own tint" do
    sign_in_as maths_teacher

    get teacher_home_path

    assert_select "h2#teacher_home_courses_title.sr-only.lg\\:not-sr-only", text: "Fiches de cours · Mathématiques"
    assert_select "nav#teacher_home_course_levels[aria-label='Vos niveaux et actions'] > ul.grid.grid-cols-4"
    assert_equal %w[course_level_3eme course_level_1ere_a course_level_tle_d course_level_invite], bubble_ids
    { "3eme" => [ "3ème", "3e", "bg-tint-indigo", "trophy", courses_path(level: "3eme", material: "mathematiques") ],
      "1ere_a" => [ "1ère A", "1re A", "bg-tint-green", "light-bulb", courses_path(level: "1ere", series: "a", material: "mathematiques") ],
      "tle_d" => [ "Tle D", "Tle D", "bg-tint-yellow", "academic-cap", courses_path(level: "tle", series: "d", material: "mathematiques") ] }
      .each do |key, (label, short, tint, icon, href)|
      assert_select "a#course_level_#{key}[href='#{href}'][title='#{label}']" do
        # Lot G : un rond pastel avec l'icône du niveau, le nom court dessous.
        assert_select "span.#{tint} svg[aria-hidden=true]"
        assert_select "span[aria-hidden=true]", text: short
        assert_select "img", 0
        assert_select ".sr-only", text: label
        assert_select ".sr-only", text: ", fiches de cours de Mathématiques"
      end
      assert_equal icon, ApplicationController.helpers.level_icon(key.split("_").first)
    end
    assert_select "a#course_level_invite", text: including("Inviter") do
      assert_select "img[src='#{illustration('inviter')}']"
    end
    assert_select "a#course_level_more", 0
    assert_select "#teacher_home_course_levels", text: including("4ème"), count: 0
    assert_select "#teacher_home_courses_empty", 0
    assert_select "a#teacher_home_courses", 0
  end

  # Lot G : « Inviter » compte dans les 8 pastilles ; ses n niveaux (n pastilles de plus sans série, une par série).
  def teacher_with_levels(count)
    names = { "6ème" => 1, "5ème" => 2, "4ème" => 3, "3ème" => 4, "2nde" => 5, "1ère" => 6 }.map { |name, position| create_level(name:, position:) }
    classrooms = (names + [ @tle ]).map { |level| create_classroom(school: @school, level:, name: "#{level.name} 1") }
    classrooms << create_classroom(school: @school, level: @tle, series: create_series(name: "D"), name: "Tle D 3") if count > 7
    classrooms << create_classroom(school: @school, level: @tle, series: create_series(name: "A"), name: "Tle A 3") if count > 8
    create_teacher(school: @school, material: create_material(name: "Mathématiques"), classrooms:)
  end

  def path_of(name) = Nokogiri::HTML.fragment(ApplicationController.helpers.ui_icon(name)).at("path")["d"]

  test "Lot G: seven levels and « Inviter » make eight pastilles, all shown, without « Plus »" do
    sign_in_as teacher_with_levels(7)

    get teacher_home_path

    assert_equal 8, bubble_ids.size
    assert_equal "course_level_invite", bubble_ids.last
    assert_select "a#course_level_more", 0
  end

  # Les icônes rendues, pas la table du helper : crayon, règle, calculatrice, trophée.
  test "Lot G: the level pastilles draw their own icon" do
    sign_in_as teacher_with_levels(7)

    get teacher_home_path

    { "6eme" => "pencil", "5eme" => "ruler", "4eme" => "calculator", "3eme" => "trophy", "2nde" => "book-open",
      "1ere" => "light-bulb", "tle" => "academic-cap" }.each do |slug, icon|
      assert_select "a#course_level_#{slug} svg path[d=?]", path_of(icon)
    end
  end

  # Salle de révision + « Inviter » + 5 niveaux + « Plus » = 8 pastilles.
  test "Lot G: with the study room and « Inviter », seven levels show five of them, then the study room, « Inviter » and « Plus »" do
    teacher = teacher_with_levels(7)
    Orm::Classroom.update_all(study_room_pilot: true)
    sign_in_as teacher

    get teacher_home_path

    ids = css_select("#teacher_home_course_levels li a").map { it["id"] }
    assert_equal 8, ids.size
    assert_equal %w[study_room_home_link course_level_invite course_level_more], ids.last(3)
  end

  test "the study room pastille is named « Révisions » everywhere, with no other name" do
    teacher = teacher_with_levels(2)
    Orm::Classroom.update_all(study_room_pilot: true)
    sign_in_as teacher

    get teacher_home_path

    link = css_select("a#study_room_home_link").first
    assert_equal "Révisions", link.text.strip
    assert_nil link["title"]
    assert_no_match(/Salle de révision/, link.to_html)
  end

  test "Lot G: eight levels show six pastilles, « Inviter » and « Plus » last, to all the courses" do
    sign_in_as teacher_with_levels(8)

    get teacher_home_path

    ids = bubble_ids
    assert_equal 8, ids.size
    assert_equal %w[course_level_invite course_level_more], ids.last(2)
    assert_select "a#course_level_more[href='#{courses_path(material: 'mathematiques')}']", text: including("Plus") do
      assert_select "svg[aria-hidden=true]"
      assert_select "*", text: /\(\d+\)/, count: 0
    end
  end

  # Lot G : la feuille grise aux coins hauts arrondis posée sur le bandeau ; titres de section cachés sur téléphone, 12 px entre sections.
  test "Lot G: the grey sheet overlaps the band with rounded top corners and sections 12 px apart" do
    sign_in_as @teacher

    get teacher_home_path

    assert_select "#teacher_home_sheet.-mt-wave-lap.rounded-t-wave.bg-mist #teacher_home.space-y-3"
  end

  test "IE-20: « Inviter » opens WhatsApp in a new tab with the invitation message and its /i/<token> link, the share counted" do
    sign_in_as @teacher

    get teacher_home_path

    link = teacher_invite_link_url(Orm::TeacherSchool.find_by!(teacher: @teacher).invite_token)
    message = I18n.t("identity.referrals.invite.message", school: "Lycée Classique d'Abidjan", link:)
    assert_match %r{/i/\h{12}\z}, link
    assert_select "#teacher_home_course_levels li[data-controller='identity--share']" \
                  "[data-identity--share-url-value='#{teacher_referral_shares_path}'][data-identity--share-link-value='#{link}']" \
                  "[data-identity--share-text-value=?]", message do
      assert_select "a#course_level_invite[href=?][target=_blank][rel=noopener]" \
                    "[data-action='identity--share#record'][data-identity--share-channel-param=whatsapp]",
                    "https://wa.me/?text=#{ERB::Util.url_encode(message)}" do
        assert_select "span", text: "Inviter"
        assert_select ".sr-only", text: "sur WhatsApp"
      end
    end
    # The « Inviter un collègue » page stays reachable by its own address; the sidebar no longer has a card for it (lot P0).
    assert_select "aside", text: /Parrainage/, count: 0
    get teacher_invite_path
    assert_response :success
  end

  test "RE-16: a teacher without a classroom this year has no level bubble, a hint, « Inviter » and the full catalog" do
    sign_in_as create_teacher(school: @school, material: @svt)

    get teacher_home_path

    assert_select "#teacher_home_courses_empty", text: "Déclarez vos classes pour retrouver ici les fiches de cours de vos niveaux."
    assert_equal %w[course_level_invite], bubble_ids
  end

  test "RE-17: a subject without a drawing of its own: the bubble carries the level, the title names the subject" do
    english = create_material(name: "Anglais", category: "literature")
    sign_in_as create_teacher(school: @school, material: english, classrooms: [ @classroom ])

    get teacher_home_path

    assert_select "h2#teacher_home_courses_title", text: "Fiches de cours · Anglais"
    assert_select "a#course_level_tle[href='#{courses_path(level: 'tle', material: english.slug)}']" do
      assert_select "span[aria-hidden=true]", text: "Tle"
      assert_select ".sr-only", text: ", fiches de cours de Anglais"
    end
  end

  # EPM-13, EPM-16 (UDR-0126 §3.2 to §3.4) : deux badges, des bulles génériques vers toutes ses matières, un badge par activité.
  test "EPM-13: a teacher of two subjects reads both badges, bubbles to all his subjects, a badge on each activity" do
    pc = create_material(name: "Physique-Chimie", category: "science")
    teacher = create_teacher(school: @school, materials: [ pc, @svt ], classrooms: [ @classroom ])
    create_student(classroom: @classroom)
    exercise = create_exercise(essential: create_essential(course: create_course(material: pc, level: @tle)))
    create_assignment(classroom: @classroom, assignable: exercise, by: teacher, **due(1))
    sign_in_as teacher

    get teacher_home_path

    assert_select "h2#teacher_home_courses_title", text: "Fiches de cours"
    assert_select "a#course_level_tle[href='#{courses_path(level: 'tle')}']" do
      assert_select "img", 0
      assert_select ".sr-only", text: ", fiches de cours de vos matières"
    end
    assert_select "#teacher_home_history li", text: /Physique-Chimie/
  end

  test "RE-18: a teacher whose primary school is inactive sees neither the « Inviter » bubble nor the invitation block" do
    @school.update!(status: "inactive")
    sign_in_as @teacher

    get teacher_home_path

    assert_response :success
    assert_equal %w[course_level_tle], bubble_ids
    assert_select "#course_level_invite", 0
    assert_select "#invite_colleagues", 0
  end

  # UDR enseignant §3.3: the « Inviter un collègue » card under lg is gone; the « Inviter » bubble and the sidebar card remain.
  test "RE-20: no invitation block in the page body any more" do
    sign_in_as @teacher

    get teacher_home_path

    assert_select "#main #invite_colleagues", 0
  end

  test "RE-28, TR-06 dropped: no « Versement », no « Prepa » amount nor FCFA" do
    sign_in_as maths_teacher

    get teacher_home_path

    # « Téléversement » is not a « Versement »: the word alone.
    assert_no_match(/(?<![[:alpha:]])versement|prepa|fcfa/i, response.body)
  end

  test "a teacher whose setup is not finished lands on the home, which asks for their classrooms (UDR §3.13)" do
    sign_in_as create_teacher(school: @school, onboarded: false)

    get teacher_home_path

    assert_response :success
    assert_select "#teacher_home_getting_started li#getting_started_classrooms a[href='#{teacher_classrooms_path}']"
  end

  test "a teacher without a primary school: one redirection, to the exit screen, which answers" do
    teacher = create_teacher(school: @school)
    Orm::TeacherSchool.where(teacher:).delete_all
    sign_in_as teacher

    get teacher_home_path

    assert_redirected_to pending_account_path
    follow_redirect!
    assert_response :success
  end

  test "a teacher whose current school is not primary and who has no primary school is sent to the exit screen" do
    other = create_school(name: "Collège Saint-Michel")
    teacher = create_teacher(school: @school)
    Orm::TeacherSchool.create!(teacher:, school: other, primary: false)
    sign_in_as teacher
    patch teacher_current_school_path, params: { school_public_id: other.public_id }
    Orm::TeacherSchool.where(teacher:, school: @school).delete_all

    get teacher_home_path

    assert_redirected_to pending_account_path
  end

  test "a student and the team receive 403" do
    [ create_student(classroom: @classroom), create_team_member ].each do |user|
      sign_in_as user

      get teacher_home_path

      assert_response :forbidden
      sign_out
    end
  end
end
