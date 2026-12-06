require "application_system_test_case"

# CL-10, CL-04 — UDR-0027, UDR-0081 §3.6. L'enseignant ouvre sa classe : il voit le bloc « Lien de la classe », copie le lien
# (toast « Lien copié », contrôleur clipboard depuis UDR-0054) sans rechargement de page, et voit la liste de ses élèves. Le bouton du code de
# récupération vise la route de B8 ; son parcours complet est rejoué au Lot E. ADR-0072, UDR-0027 (amendée le
# 2026-10-02) : « Cours assignés » a disparu de la page. Lot E de fonctions-espace-eleve (UDR-0062 §3.4, §3.5) : ses
# exercices assignés et leurs comptes, le suivi qui nomme les élèves ; plus de jours de séance ni de bloc « Cours » (UDR enseignant §3.5).
class Classroom::ClassroomPageTest < ApplicationSystemTestCase
  # L'accueil enseignant appartient au Lot D3 : tant qu'il n'est pas fusionné, un remplaçant répond là où la connexion
  # arrive, comme dans test/system/teams/schools_test.rb. Un contrôleur fusionné se charge seul, le remplaçant s'efface.
  unless Object.const_defined?("Classroom::TeacherHomesController")
    Classroom.const_set(:TeacherHomesController, Class.new(AuthenticatedController) { def show = render(html: "home", layout: true) })
  end

  setup do
    school = create_school(name: "Lycée Classique d'Abidjan")
    @classroom = create_classroom(school:, level: create_level(name: "Tle"), series: create_series(name: "D"), name: "Tle D 1",
                                  max_students: 60)
    @teacher = create_teacher(school:, classrooms: [ @classroom ])
    @course = create_course(name: "Génétique et évolution", material: create_material(name: "SVT", category: "science"))
    create_assignment(classroom: @classroom, assignable: create_exercise(essential: create_essential(course: @course)), by: @teacher)
    @awa = create_student(classroom: @classroom, first_name: "Awa", last_name: "Bamba")
    @koffi = create_student(classroom: @classroom, first_name: "Koffi", last_name: "Yao")
    create_exercise_session(student: @awa, status: "completed", score_percent: 100)
    page.driver.browser.execute_cdp("Browser.grantPermissions", permissions: %w[clipboardReadWrite clipboardSanitizedWrite])
    sign_in_as @teacher
  end

  def scope = "classroom.classrooms"

  # Le menu ⋮ de l'en-tête, puis « Inscrire des élèves » : la fenêtre porte le lien, WhatsApp et le QR code.
  # UDR classe-enseignant-wave §3.3 : la classe ne montre que les devoirs des matières de l'enseignant.
  def own_exercise(**attrs)
    svt = Orm::TeacherSchoolMaterial.find_by!(teacher: @teacher).material
    course = create_course(level: @classroom.level, series: @classroom.series, material: svt)
    create_exercise(essential: create_essential(course:), **attrs)
  end

  def open_invite
    click_menu_action("main", I18n.t("#{scope}.menu.invite"))
    assert_selector "#classroom_link"
  end

  test "l'enseignant voit le lien de la classe, le copie sans rechargement, et voit ses élèves" do
    visit classroom_path(@classroom.public_id)

    assert_selector "h1", text: "Tle D 1"
    assert_no_selector "[id*=join_code]"
    assert_no_selector "#classroom_headcount"
    # Lot B (UDR classe-enseignant-wave §3.2) : le lien de la classe est dans la fenêtre « Inscrire des élèves » du menu ⋮.
    assert_no_selector "#classroom_link"
    assert_no_selector "#assigned_courses"
    assert_no_text "Cours assignés"
    assert_no_text "Génétique et évolution"
    assert_selector "#classroom_roster [id^=student_]", count: 2
    assert_selector "#student_#{@awa.public_id}", text: "Awa Bamba"
    assert_selector "#student_#{@awa.public_id}", text: "Awa Bamba"
    assert_no_text "100 %"
    assert_no_page_reload do
      # La barre latérale a son propre « Copier le lien » (parrainage, UDR-0069 §3.6) : on vise celui du bloc de la classe.
      open_invite
      within("#classroom_link") { click_on I18n.t("#{scope}.link.copy") }

      assert_toast I18n.t("#{scope}.link.copied")
      click_on I18n.t("#{scope}.menu.close")
    end
    assert_equal URI.join(page.current_url, join_classroom_path(@classroom.reload.link_token)).to_s,
                 page.evaluate_async_script("navigator.clipboard.readText().then(arguments[0])")

    # rapports-de-classe (memo Q4, UDR-0108 §3.2) : la ligne n'a plus de menu ⋮ ; le nom mène à la fiche, où le code de
    # récupération ouvre toujours la modale du code.
    assert_no_selector "#student_#{@koffi.public_id} button[aria-haspopup=menu]"
    assert_no_page_reload do
      issue_recovery_code_from_roster("#student_#{@koffi.public_id}")
      assert_selector "turbo-frame#modal dialog#pin-recovery-code-modal[open]"
      assert_toast I18n.t("identity.pin_recovery_codes.create.issued")
      click_on I18n.t("identity.pin_recovery_codes.code.close")
    end
    assert_current_path classroom_student_path(@classroom.public_id, @koffi.public_id)
  end

  test "une copie refusée par le navigateur le dit" do
    visit classroom_path(@classroom.public_id)
    page.execute_script("navigator.clipboard.writeText = () => Promise.reject(new Error('refusé'))")
    open_invite

    within("#classroom_link") { click_on I18n.t("#{scope}.link.copy") }

    assert_toast I18n.t("shared.clipboard.failed")
    assert_no_selector "#toasts", text: I18n.t("#{scope}.link.copied")
  end

  test "sur un téléphone, la page tient dans la largeur et le lien se copie" do
    with_mobile_viewport do
      visit classroom_path(@classroom.public_id)

      open_invite
      assert_selector "#classroom_link"
      assert page.evaluate_script("document.documentElement.scrollWidth <= document.documentElement.clientWidth"),
             "la page déborde en largeur"
      click_on I18n.t("#{scope}.link.copy")
      assert_toast I18n.t("#{scope}.link.copied")
      assert find("#classroom_whatsapp_share")[:href].start_with?("https://wa.me/?text=")
      growth_shot("390-classe-partager-whatsapp", desktop: false, scroll_to: "#classroom_whatsapp_share")
    end
  end

  test "CP-08: le lien de la classe se partage sur WhatsApp, avec un message prêt pour le groupe de la classe" do
    visit classroom_path(@classroom.public_id)
    open_invite

    share = find("#classroom_whatsapp_share")
    text = CGI.unescape(share[:href].delete_prefix("https://wa.me/?text="))
    assert_includes text, "Tle D 1"
    assert_includes text, "/c/#{@classroom.reload.link_token}"
    assert_no_match(/Awa|Bamba|Koffi|Yao/, text)
    growth_shot("1280-classe-partager-whatsapp", scroll_to: "#classroom_link")
  end

  test "l'enseignant lit ses exercices, le suivi d'un exercice qui nomme chaque élève, et revient à sa classe" do
    [ 1, 4 ].each { Orm::ClassroomSessionDay.create!(teacher: @teacher, classroom: @classroom, weekday: it) }
    svt = Orm::TeacherSchoolMaterial.find_by!(teacher: @teacher).material
    tle_course = create_course(level: @classroom.level, series: @classroom.series, material: svt, name: "La cellule")
    exercise = create_exercise(essential: create_essential(course: tle_course, name: "La mitose"), title: "Phases de la mitose")
    assignment = travel_to(Time.zone.local(2026, 10, 5, 9)) do
      create_assignment(classroom: @classroom, assignable: exercise, by: @teacher, due_on: Date.new(2026, 10, 8))
    end
    create_exercise_session(student: @koffi, exercise:, status: "completed", classroom_assignment: assignment,
                            completed_at: Time.zone.local(2026, 10, 9, 10))

    visit classroom_path(@classroom.public_id)

    # UDR suivi-de-la-classe-sur-une-lecon §3.4 : « Vos jours de séance » est de retour sur la page, renseigné.
    assert_selector "#inner_subtitle", text: "séances le lundi et jeudi"
    within "#assignment_#{assignment.public_id}" do
      assert_text "pour jeu. 8 oct."
      assert_text "1/2"
      assert_text "1 en retard"
    end
    within("#assignment_#{assignment.public_id}") { click_on "Phases de la mitose" }

    assert_current_path classroom_assignment_path(@classroom.public_id, assignment.public_id)
    assert_selector "h1", text: "Phases de la mitose"
    # rapports-de-classe, Lot C (UDR-0109 §3.1) : chaque nom mène à la fiche de l'élève dans la classe.
    # ux-compte-enseignant, Lot C : « Pas encore faits » s'ouvre d'abord ; « Faits » donne les autres, chacun avec son lien.
    within "#comprehension_students" do
      assert_selector "li", count: 1
      # ADR-0079 §4.8 : Awa n'a pas encore fait l'exercice ; elle est nommée pour être relancée, « En retard » la date passée.
      assert_link "Awa Bamba", href: classroom_student_path(@classroom.public_id, @awa.public_id)
      assert_selector "li", text: /Awa Bamba\s+Pas encore fait\s+En retard/
    end
    click_on "Faits 1"
    within "#comprehension_students" do
      assert_selector "li", count: 1
      assert_link "Koffi Yao", href: classroom_student_path(@classroom.public_id, @koffi.public_id)
      assert_selector "li", text: /Koffi Yao\s+Fait le 9 oct\./
    end

    # Le retour mène à la classe, qui n'a plus de bande « Fiches de cours » (les cours s'ouvrent depuis l'accueil et l'onglet Cours).
    find("#inner_back").click
    assert_current_path classroom_path(@classroom.public_id)
    assert_no_selector "#classroom_courses"
  end

  test "sur un téléphone, les blocs de la classe et le suivi tiennent dans la largeur" do
    assignment = create_assignment(classroom: @classroom, assignable: own_exercise(title: "Un titre d'exercice assez long pour un écran étroit"),
                                   by: @teacher)
    with_mobile_viewport do
      visit classroom_path(@classroom.public_id)

      assert_selector "#inner_subtitle"
      assert_selector "#assignment_#{assignment.public_id}", text: "0/2"
      # UDR accueil-enseignant-actions §3.6 : une ligne d'au moins 44 px.
      assert_no_selector "#classroom_courses"
      within("#student_#{@koffi.public_id}") do
        assert_operator page.evaluate_script("document.getElementById('student_#{@koffi.public_id}').getBoundingClientRect().height"), :>=, 44
        # « Aucune session terminée » ne doit pas écraser le nom.
        assert_selector "span", exact_text: "Koffi Yao"
        name = find("span", exact_text: "Koffi Yao", match: :first)
        assert_equal name.evaluate_script("this.scrollWidth"), name.evaluate_script("this.clientWidth"), "le nom est tronqué"
      end
      assert page.evaluate_script("document.documentElement.scrollWidth <= document.documentElement.clientWidth"),
             "la page de la classe déborde en largeur"

      visit classroom_assignment_path(@classroom.public_id, assignment.public_id)
      assert_text "sans date limite"
      assert page.evaluate_script("document.documentElement.scrollWidth <= document.documentElement.clientWidth"),
             "le suivi déborde en largeur"
    end
  end
end
