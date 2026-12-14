require "application_system_test_case"

# CL-22, CL-10 (volet élève) — UDR-0011, UDR-0076 §3.2, UDR-0086 (ma-classe-eleve). L'élève ouvre « Ma classe » depuis le
# menu de l'avatar, sans rechargement de page : plus de retour « Accueil », la carte de la classe sans code, les cours de
# ses exercices assignés en bande défilante, ses devoirs reçus en feuilles, ses exercices traités au meilleur
# score ; sur ordinateur, les assignés à gauche (2/3), les traités à droite (1/3) et « Ma classe » actif dans le menu de gauche.
class Classroom::StudentClassroomTest < ApplicationSystemTestCase
  DESKTOP_VIEWPORT = [ 1440, 900 ].freeze

  setup do
    @classroom = create_classroom(name: "Tle D 1", school: create_school(name: "Lycée Classique"),
                                  level: create_level(name: "Tle"), series: create_series(name: "D"))
    @student = create_student(classroom: @classroom, first_name: "Aya")
    create_teacher(school: @classroom.school, classrooms: [ @classroom ])
    # UDR-0013, amendement du 2026-10-01 : le cours de l'exercice assigné est du niveau et de la série de la classe.
    @course = create_course(name: "Génétique et évolution", material: create_material(name: "SVT", category: "science"),
                            level: @classroom.level, series: @classroom.series)
    @essential = create_essential(course: @course)
    (1..4).each do |rank|
      create_assignment(classroom: @classroom, assignable: create_exercise(essential: @essential, title: "Devoir #{rank}"),
                        assigned_at: rank.hours.ago)
    end
    done = create_exercise(essential: @essential, title: "Méiose, le bilan")
    record_medal(create_exercise_session(student: @student, exercise: done, status: "completed", score_percent: 80))
  end

  def rect(id) = page.evaluate_script("document.getElementById(#{id.to_json}).getBoundingClientRect().toJSON()")

  # CA-1, CA-5 : à 390 px, depuis le libellé de classe du bandeau de l'accueil (Lot J : plus de carte de classe) ; « Ma classe » en surbrillance, ni retour « Accueil » ni barre du bas.
  test "at 390 px, from the band's class label: no « Accueil » link, the classroom, one sheet per assigned exercise, the score" do
    # Challenger : avec trois cours, la bande élargissait toute la page (485 px pour 390) ; seule la bande doit défiler.
    # Audit ux-pages-eleve (2026-10-06) : un titre d'exercice réel, tronqué sur une ligne, l'élargissait aussi (611 px).
    create_assignment(classroom: @classroom, assigned_at: 1.minute.ago, assignable: create_exercise(
      essential: @essential, title: "Appliquer — Calculer des limites et lever une indétermination dans une fonction rationnelle"
    ))
    [ %w[Fonctions Mathématiques], %w[Électricité Physique-Chimie] ].each do |name, material|
      course = create_course(name:, material: create_material(name: material), level: @classroom.level, series: @classroom.series)
      create_assignment(classroom: @classroom, assignable: create_exercise(essential: create_essential(course:)))
    end
    sign_in_as @student

    with_mobile_viewport do
      visit student_home_path
      assert_no_page_reload do
        find("#student_band_class").click
        assert_current_path student_classroom_path
      end

      # UDR-0173 §3 : écran intérieur, ni en-tête ni barre ; la flèche retour et le grand titre, la classe en sous-titre.
      assert_no_selector "header.h-bar"
      assert_no_selector "nav.bottom-0"
      assert_selector "a#inner_back[href='#{student_home_path}']"
      assert_selector "#inner_subtitle", text: "Tle D 1 · Tle · D · Lycée Classique"
      assert_no_selector "[id*=join_code]"
      within("#student_classroom_courses") { assert_link "Génétique et évolution", href: course_path(@course.slug) }
      within "#student_classroom_treated" do
        assert_link "Méiose, le bilan"
        assert_text "Médaille Or"
        assert_selector "[data-grade]", text: "16/20"
      end
      assert_single_primary_action
      # prepare-interros-cahier, Lot F puis sujet-avant-de-commencer, Lot B : chaque exercice assigné seul est un envoi d'un exercice, une case
      # « Prépare interros » ; la feuille à rendre est sur sa page.
      within "#student_classroom_assigned" do
        # UDR-0173 règle 8 : 3 lignes, puis « Voir plus (4) ».
        assert_selector "li a", count: 3
        assert_no_selector ".ps-sheet"
        assert_no_button I18n.t("catalog.courses.sheets.hand_in")
        assert_no_page_reload { click_on I18n.t("shared.screens.more", count: 4) }
        assert_selector "li a", count: 7
      end
      assert_equal 0, page.evaluate_script("document.documentElement.scrollWidth - document.documentElement.clientWidth")
    end
  end

  # UDR-0173 §3 : à 1 440 px aussi, un écran intérieur : une colonne de 720 px au plus, à faire d'abord, sans menu de gauche.
  test "at 1 440 px, one column of 720 px at most, the assigned exercises above the treated ones, without the left menu" do
    sign_in_as @student

    with_mobile_viewport(DESKTOP_VIEWPORT) do
      visit student_classroom_path

      assert_no_selector "aside a[href='#{student_classroom_path}']"
      assigned = rect("student_classroom_assigned")
      treated = rect("student_classroom_treated")
      assert_operator assigned["bottom"], :<=, treated["top"], "« Exercices traités » n'est pas sous les assignés"
      assert_in_delta assigned["width"], treated["width"], 1
      assert_operator rect("student_classroom")["width"], :<=, 720
    end
  end

  # UDR accueil-eleve-qr-agrandi CA-1, CA-2, déplacé de l'accueil (Lot J, UDR accueil-eleve-ton-prochain-exercice §3.5) : la ligne
  # « Inviter des camarades » ouvre le QR ; plein écran au téléphone, Échap ferme et rend le focus à la ligne.
  test "at 390 px, « Inviter des camarades » opens the QR full screen, Escape closes it and gives the focus back" do
    sign_in_as @student

    with_mobile_viewport do
      visit student_classroom_path

      assert_selector "#student_classroom_invite", text: I18n.t("classroom.student_classrooms.invite.title")
      find("#student_school_qr_button").click
      dialog = find("dialog#student_school_qr_dialog[open]")
      settle(dialog)
      assert_equal [ 0, 0, 390 ], [ dialog.rect.x.round, dialog.rect.y.round, dialog.rect.width.round ]
      assert_equal page.evaluate_script("window.innerHeight"), dialog.rect.height.round
      assert_selector "#student_school_qr_large svg"
      assert_link I18n.t("classroom.student_classrooms.invite.qr_dialog.whatsapp"), href: /\Ahttps:\/\/wa\.me\/\?text=/
      send_keys :escape
      assert_no_selector "dialog#student_school_qr_dialog[open]"
      assert_equal "student_school_qr_button", page.evaluate_script("document.activeElement.id")
    end
  end

  test "at 1 440 px, the QR opens as a centred window, a click on the backdrop closes it" do
    sign_in_as @student

    with_mobile_viewport(DESKTOP_VIEWPORT) do
      visit student_classroom_path

      find("#student_school_qr_button").click
      dialog = find("dialog#student_school_qr_dialog[open]")
      settle(dialog)
      assert_operator dialog.rect.width, :<=, 384
      assert_in_delta 720, dialog.rect.x + dialog.rect.width / 2, 2
      page.driver.browser.action.move_to_location(20, 20).click.perform
      assert_no_selector "dialog#student_school_qr_dialog[open]"
    end
  end

  private

  # La fenêtre glisse à l'ouverture (mouvement autorisé) : on la mesure une fois ses animations finies.
  def settle(element)
    page.evaluate_async_script("Promise.all(arguments[0].getAnimations().map(a => a.finished)).then(() => arguments[1]())", element)
  end
end
