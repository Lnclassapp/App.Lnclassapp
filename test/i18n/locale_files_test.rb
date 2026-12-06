require "test_helper"

# Every French locale file lives under `fr:`, defines each key once, and speaks the UDR-0007 and UDR-0130 vocabulary.
class LocaleFilesTest < ActiveSupport::TestCase
  FILES = Rails.root.glob("config/locales/**/*.fr.yml").freeze
  FORBIDDEN = /(?<![[:alpha:]])(habilet|notions? clés?|leçon|quiz|essai|platine|trophée|badges?|essentielle)/i
  # UDR-0130 : le titre de la liste des fiches de révision d'une fiche de cours, décidé par le porteur. « leçon » y
  # désigne la fiche de cours parente ; seule cette valeur exacte, sous ces clés, est admise.
  ALLOWED = {
    "fr.catalog.courses.show.essentials_title" => "Révisions de la leçon",
    "fr.classroom.classroom_courses.show.essentials_title" => "Révisions de la leçon",
    # UDR page de la leçon (refonte-page-lecon) §3.9 : « leçon » y désigne la fiche de cours.
    "fr.catalog.courses.show.lesson_wide_title" => "Toute la leçon",
    "fr.classroom.classroom_courses.show.lesson_wide_title" => "Toute la leçon",
    "fr.assessment.exercises.show.lesson_wide" => "Toute la leçon",
    "fr.assessment.session_results.show.back_to_lesson" => "Retour à la leçon",
    # UDR-0140 (correction-comme-en-classe, CA-10) : la carte « À revoir » d'un exercice de toute la leçon.
    "fr.assessment.session_results.show.to_review_lesson_html" => "À revoir dans la leçon : %{questions}",
    "fr.assessment.session_results.show.whole_lesson" => "Toute la leçon",
    # UDR-0173 écrans minimalistes style Wave §3 (décision du porteur, maquettes validées le 2026-11-14) : « Leçon n » sur la tuile et le sous-titre.
    "fr.catalog.courses.lesson_tile.number" => "Leçon %{number}",
    "fr.catalog.courses.material.search" => "Chercher une leçon",
    # UDR-0195 : les mêmes leçons dans le catalogue de l'enseignant, comptées par niveau.
    "fr.catalog.courses.teacher_header.search" => "Chercher une leçon",
    "fr.catalog.courses.teacher_header.level_subtitle.one" => "%{material} · %{count} leçon",
    "fr.catalog.courses.teacher_header.level_subtitle.other" => "%{material} · %{count} leçons",
    "fr.catalog.courses.teacher_levels.title.one" => "%{level} · %{count} leçon",
    "fr.catalog.courses.teacher_levels.title.other" => "%{level} · %{count} leçons",
    "fr.catalog.courses.teacher_lesson.number" => "Leçon %{number}",
    "fr.catalog.courses.teacher_lesson.whole_lesson" => "Toute la leçon"
  }.freeze

  test "the French locale files exist" do
    assert_operator FILES.size, :>=, 6
  end

  test "every French file sits under fr:" do
    FILES.each do |path|
      assert_equal [ "fr" ], YAML.load_file(path).keys, "#{relative(path)} doit n'avoir que la racine fr:"
    end
  end

  test "no key is written twice in the same file" do
    FILES.each do |path|
      assert_empty duplicates(Psych.parse_file(path).root), "clés en double dans #{relative(path)}"
    end
  end

  test "no translation is defined by two files" do
    owners = Hash.new { |hash, key| hash[key] = [] }
    FILES.each { |path| leaves(YAML.load_file(path)).each { owners[it] << relative(path) } }

    assert_empty owners.select { |_, paths| paths.size > 1 }
  end

  # The import report shows each error by its code (teams/imports/_import_errors): a code without a message would
  # print « translation missing » to the team.
  test "every import error code has its French message" do
    missing = Entities::Catalog::ImportError::CODES.reject { I18n.exists?("teams.imports.error_codes.#{it}", :fr) }

    assert_empty missing
  end

  test "no term forbidden by UDR-0007 or UDR-0130" do
    offences = FILES.flat_map do |path|
      leaves(YAML.load_file(path), values: true).filter_map do |key, value|
        "#{relative(path)} #{key}" if value.to_s.match?(FORBIDDEN) && ALLOWED[key] != value
      end
    end

    assert_empty offences
  end

  test "the vocabulary pattern catches what it must" do
    [ "Habileté", "Notion clé", "notions clés", "Leçon", "Quiz", "Essai", "Platine", "Badge", "Badges", "Trophée",
      "Fiche essentielle", "fiches essentielles" ].each do |term|
      assert_match FORBIDDEN, term
    end
    [ "Fiche de révision", "Fiche de cours", "Révise l'essentiel du cours", "Médaille Or", "Pas encore" ].each do |term|
      assert_no_match FORBIDDEN, term
    end
  end

  test "the UDR-0130 exceptions are the listed values alone, with their exact wording" do
    assert(ALLOWED.values.all? { it.match?(FORBIDDEN) })
    assert_equal [ "Révisions de la leçon", "Toute la leçon",
                   "Retour à la leçon", "À revoir dans la leçon : %{questions}", "Leçon %{number}", "Chercher une leçon",
                   "%{material} · %{count} leçon", "%{material} · %{count} leçons",
                   "%{level} · %{count} leçon", "%{level} · %{count} leçons" ], ALLOWED.values.uniq
    ALLOWED.each { |key, value| assert_equal value, I18n.t(key.delete_prefix("fr."), locale: :fr) }
  end

  private

  def relative(path) = path.relative_path_from(Rails.root).to_s

  def duplicates(node)
    return [] unless node.respond_to?(:children) && node.children

    own = if node.is_a?(Psych::Nodes::Mapping)
      keys = node.children.each_slice(2).map { |key, _| key.value }
      keys.tally.select { |_, count| count > 1 }.keys
    end
    Array(own) + node.children.flat_map { duplicates(it) }
  end

  def leaves(hash, prefix = nil, values: false)
    hash.flat_map do |key, value|
      path = [ prefix, key ].compact.join(".")
      next leaves(value, path, values:) if value.is_a?(Hash)

      [ values ? [ path, value ] : path ]
    end
  end
end
