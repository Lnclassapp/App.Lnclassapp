require "application_system_test_case"

# Lot D (ux-compte-enseignant) : les Fiches de cours de l'enseignant. Un rond de niveau de l'accueil ouvre ce niveau seul, titré
# « Tle D » ; un bivalent change de matière par les puces ; une tuile mène à la leçon. Le reste (numéros,
# absence de « Progression DPFC ») est lu dans test/controllers/catalog/courses_controller_test.rb.
class Catalog::TeacherCoursesTest < ApplicationSystemTestCase
  setup do
    @level = create_level(name: "Tle")
    @series = create_series(name: "D")
    link_level_series(level: @level, series: @series)
    @maths = create_material(name: "Mathématiques", shortname: "Maths")
    @pc = create_material(name: "Physique-Chimie", shortname: "PC")
    @limits = create_course(name: "Limites et continuité", level: @level, series: @series, material: @maths,
                            subtitle: "Leçon 1 · Progression DPFC 2026-2027")
    @derivatives = create_course(name: "Fonctions dérivées", level: @level, series: @series, material: @maths,
                                 subtitle: "Leçon 2 · Progression DPFC 2026-2027")
    @mechanics = create_course(name: "Mécanique", level: @level, series: @series, material: @pc)
    @infinity = create_essential(course: @limits, name: "Limites en l'infini")
    @teacher = create_teacher(materials: [ @maths, @pc ], classrooms: [ create_classroom(level: @level, series: @series) ])
  end

  test "on a phone, the teacher opens a level from the home, sees only its lessons without level chips, searches and opens a lesson" do
    sign_in_as @teacher

    with_mobile_viewport do
      visit courses_path(level: "tle", series: "d")
      assert_selector "h1", text: "Tle D"
      assert_selector "#inner_subtitle", text: "Mathématiques · 2 leçons"
      assert_no_selector "#courses_level_chips"
      assert_no_selector "form#courses-filters select"
      assert_selector "#courses_material_chips a[aria-current=true]", text: "Maths"
      assert_selector "#courses_list li", count: 2
      assert page.evaluate_script("document.documentElement.scrollWidth <= window.innerWidth"), "la page défile sur le côté"

      assert_no_page_reload do
        fill_in I18n.t("catalog.courses.teacher_header.search"), with: "derivees"
        assert_selector "#courses_list li", count: 1
        assert_selector "#course_#{@derivatives.slug}"
      end

      find("#courses_material_chips a", text: "PC").click
      assert_selector "#course_#{@mechanics.slug}"
      assert_no_selector "#course_#{@limits.slug}"

      find("#courses_material_chips a", text: "Maths").click
      assert_selector "#courses_material_chips a[aria-current=true]", text: "Maths"
      assert_no_selector "#course_#{@mechanics.slug}"
      find("#course_#{@limits.slug} a").click
      assert_current_path course_path(@limits.slug)
    end
  end

  test "at 1280 px, the teacher reads 8 tiles per row in the order of the progression, « Cours » active in the sidebar" do
    # Lesson 10 is the oldest and first in the alphabet: an order by creation date or by name would put it first, not last.
    algebra = create_course(name: "Algèbre", level: @level, series: @series, material: @maths, subtitle: "Leçon 10 · Progression DPFC 2026-2027",
                            created_at: 1.year.ago)
    sign_in_as @teacher

    with_window([ 1280, 900 ]) do
      visit courses_path
      assert_selector "h1", text: "Fiches de cours"
      assert_no_selector "#courses_level_chips"
      assert_selector "#courses_list h2", text: "Tle D · 3 leçons"

      assert_selector "aside a[aria-current=page]", text: I18n.t("shared.navigation.courses")
      assert_selector "aside a[aria-current=page]", count: 1
      assert_equal %W[course_#{@limits.slug} course_#{@derivatives.slug} course_#{algebra.slug}],
                   all("#courses_list li").map { it[:id] }

      tops = page.evaluate_script(<<~JS)
        Array.from(document.querySelectorAll("#courses_list li")).map((li) => Math.round(li.getBoundingClientRect().top))
      JS
      assert_equal 1, tops.uniq.size, "les tuiles ne sont pas sur une seule ligne"
      assert page.evaluate_script("document.documentElement.scrollWidth <= window.innerWidth"), "la page défile sur le côté"
    end
  end

  private

  def with_window(size)
    window = page.current_window
    original = window.size
    window.resize_to(*size)
    yield
  ensure
    window.resize_to(*original)
  end
end
