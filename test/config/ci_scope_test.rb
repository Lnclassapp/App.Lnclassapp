require "test_helper"
require "tmpdir"
require Rails.root.join("script/ci/scope").to_s

# ADR-0107 : a branch owes the CI of its level, and a code that already got a green verdict is not played again.
class CiScopeTest < ActiveSupport::TestCase
  def level(changed, branch: "feature/x", full: false) = CiScope.level(branch:, changed:, full:)

  test "Markdown outside the code is a doc change, wherever it lives" do
    assert_equal :doc, level([ "docs/decisions/adr/0107-x.md", "CLAUDE.md", ".claude/agents/chores.md" ])
    assert_equal :doc, level([]), "a branch with nothing new owes nothing more than the guards"
  end

  test "Markdown inside the code, or anything else, is code" do
    assert_equal :pr, level([ "docs/x.md", "app/views/teams/home.html.erb" ])
    assert_equal :pr, level([ "test/domain/README.md" ])
    assert_equal :pr, level([ "app/domain/school/x.rb", "config/locales/fr.yml" ]), "locales are not broad"
  end

  test "a change no mapping can follow plays the whole suite" do
    %w[Gemfile Gemfile.lock package.json yarn.lock test/test_helper.rb test/application_system_test_case.rb docs/contenus/VERSION].each do |path|
      assert_equal :train, level([ "app/x.rb", path ]), path
    end
  end

  test "a migration, a fixture, a route or the CI itself stays at the pr level" do
    %w[db/migrate/1_x.rb db/schema.rb test/fixtures/users.yml config/routes.rb config/initializers/x.rb
       config/ci.rb script/ci/plan.rb bin/ci-quiet test/support/x.rb .rubocop.yml docs/contenus/a.json].each do |path|
      assert_equal :pr, level([ "app/x.rb", path ]), path
    end
  end

  test "Develop, Staging, main and --full play the train" do
    %w[Develop Staging main].each { assert_equal :train, level([ "docs/x.md" ], branch: it) }
    assert_equal :train, level([ "docs/x.md" ], full: true)
  end

  test "the tests of a pr run: the changed tests, the mirror of each file, and every test that names its constant" do
    files = {
      "test/domain/school/use_cases/close_year_test.rb" => "",
      "test/controllers/years_controller_test.rb" => "School::UseCases::CloseYear.new",
      "test/lib/text/slug_test.rb" => "",
      "test/models/other_test.rb" => "nothing",
      "test/system/years_test.rb" => "CloseYear"
    }
    tests = CiScope.tests_for(
      [ "app/domain/school/use_cases/close_year.rb", "lib/text/slug.rb", "test/models/other_test.rb", "docs/x.md" ],
      test_files: files.keys, read: files.method(:[])
    )

    assert_equal %w[test/controllers/years_controller_test.rb test/domain/school/use_cases/close_year_test.rb
                    test/lib/text/slug_test.rb test/models/other_test.rb], tests
  end

  test "a test helper plays the tests that call it; another file, those that name it, its fixture set or folder" do
    files = {
      "test/models/user_test.rb" => "users(:ada)",
      "test/views/sprite_test.rb" => 'page.css("svg > use") # the reading rebuilds it',
      "test/javascript_bundle_test.rb" => 'File.read("app/assets/builds/application.js")',
      "test/integration/schema_test.rb" => "config/schemas/course.v1.json",
      "test/infrastructure/lessons_test.rb" => 'glob("docs/contenus/lecons/**/*.json")',
      "test/models/other_test.rb" => "nothing",
      "test/support/factories/identity.rb" => "module Factories\n  def create_teacher(name)\n  end\nend",
      "test/domain/teacher_test.rb" => "create_teacher(\"Ada\")"
    }
    tests = CiScope.tests_for(
      [ "test/support/factories/identity.rb", "test/support/gone.rb", "test/fixtures/users.yml", "config/schemas/course.v1.json", "docs/contenus/lecons/tle/a.json" ],
      test_files: files.keys.grep(/_test\.rb\z/), read: files.method(:[])
    )

    assert_equal %w[test/domain/teacher_test.rb test/infrastructure/lessons_test.rb test/integration/schema_test.rb
                    test/models/user_test.rb], tests
  end

  test "the tests of the data sets play for a change of the sets or of themselves, never for the code they name" do
    files = { "test/db/seeds/standard_seed_test.rb" => "StandardTestSet Orm::School", "test/db/seeds/develop_stage_test.rb" => "StandardTestSet",
              "test/models/school_test.rb" => "Orm::School" }
    select = ->(*changed) { CiScope.tests_for(changed, test_files: files.keys, read: files.method(:[])) }

    assert_equal %w[test/models/school_test.rb], select.("app/infrastructure/orm/school.rb")
    assert_equal %w[test/db/seeds/develop_stage_test.rb], select.("app/infrastructure/orm/standard_test_set.rb", "test/db/seeds/develop_stage_test.rb")
    assert_equal %w[test/db/seeds/develop_stage_test.rb test/db/seeds/standard_seed_test.rb], select.("app/x/standard_test_set.rb", "db/seeds/catalog.rb")
  end

  test "a seed script plays the tests that name db/seeds or its path, never those of the context it is named after" do
    files = { "test/db/seeds_test.rb" => 'load Rails.root.join("db/seeds/#{name}.rb")', "test/db/seeds/sante_test.rb" => 'SEEDS.join("standard/activite.rb")',
              "test/controllers/catalog/courses_controller_test.rb" => "Repositories::Catalog::CourseRepository Entities::School::Drena" }
    select = ->(changed) { CiScope.tests_for([ changed ], test_files: files.keys, read: files.method(:[])) }

    %w[db/seeds.rb db/seeds/catalog.rb db/seeds/school.rb].each { assert_equal %w[test/db/seeds_test.rb], select.(it), it }
    assert_equal %w[test/db/seeds/sante_test.rb test/db/seeds_test.rb], select.("db/seeds/standard/activite.rb")
  end

  test "each script of the standard set plays at least one test of the data sets" do
    test_files = Dir["test/**/*_test.rb"]
    scripts = Dir["db/seeds/standard/*.rb"]

    refute_empty scripts
    scripts.each do |script|
      assert CiScope.tests_for([ script ], test_files:).any? { it.start_with?(CiScope::DATASET_TESTS) }, script
    end
  end

  test "the flat fallback of the pre-commit mapping: same first segment, base name" do
    files = { "test/controllers/years_controller_test.rb" => "" }
    tests = CiScope.tests_for([ "app/controllers/school/years_controller.rb" ], test_files: files.keys, read: files.method(:[]))

    assert_equal [ "test/controllers/years_controller_test.rb" ], tests
  end

  test "Rubocop inspects the changed Ruby files, or the whole tree when its configuration moves" do
    Dir.mktmpdir do |dir|
      Dir.chdir(dir) do
        FileUtils.mkdir_p(%w[app bin])
        %w[app/x.rb app/y.html.erb bin/ruby_tool bin/shell_tool Gemfile].each { File.write(it, "") }
        script = ->(path) { path == "bin/ruby_tool" }
        changed = %w[app/x.rb app/y.html.erb app/gone.rb bin/ruby_tool bin/shell_tool Gemfile docs/a.md]

        assert_equal %w[app/x.rb bin/ruby_tool Gemfile], CiScope.rubocop_targets(changed, ruby_script: script)
        assert_equal :all, CiScope.rubocop_targets([ "app/x.rb", ".rubocop.yml" ], ruby_script: script)
        assert_empty CiScope.rubocop_targets([ "docs/a.md" ], ruby_script: script)
      end
    end
  end

  test "the fingerprint ignores the Markdown outside the code, nothing else" do
    tree = "100644 blob aaa\tapp/x.rb\n100644 blob bbb\tdocs/a.md\n"

    assert_equal CiScope.fingerprint(tree), CiScope.fingerprint(tree.sub("bbb", "ccc"))
    assert_not_equal CiScope.fingerprint(tree), CiScope.fingerprint(tree.sub("aaa", "ddd"))
    assert_not_equal CiScope.fingerprint(tree), CiScope.fingerprint(tree + "100644 blob eee\tapp/README.md\n")
  end

  test "a green level proves the levels below it, never above" do
    Dir.mktmpdir do |dir|
      verdicts = CiScope::Verdicts.new(File.join(dir, "verdicts"))
      assert_nil verdicts.find("f1", :doc)

      verdicts.record("f1", :pr, "Preuve pr")
      assert_equal "Preuve pr", verdicts.find("f1", :doc)
      assert_equal "Preuve pr", verdicts.find("f1", :pr)
      assert_nil verdicts.find("f1", :train)
      assert_nil verdicts.find("f2", :doc), "another code"

      verdicts.record("f1", :train, "Preuve train")
      assert_equal "Preuve train", verdicts.find("f1", :pr)
    end
  end

  # Chantier ci-rejeu-cible: each step keeps a verdict for the files it reads, and only for those.
  test "a step's inputs: only and except prefixes, the Markdown never, the other runs' tests left out of the system run" do
    unit = CiScope::INPUTS.fetch(:unit)
    assert unit.include?("app/domain/school/x.rb")
    assert unit.include?("app/assets/images/logo.svg"), "an image breaks image_tag in any view test"
    %w[app/javascript/controllers/x.js app/assets/stylesheets/a.css test/system/x_test.rb test/performance/x_test.rb].each do |path|
      refute unit.include?(path), path
    end

    system = CiScope::INPUTS.fetch(:system)
    assert system.include?("app/javascript/controllers/x.js")
    assert system.include?("test/system/x_test.rb")
    assert system.include?("test/support/factories.rb")
    refute system.include?("test/models/user_test.rb"), "a unit test is never loaded by the system run"

    front = CiScope::INPUTS.fetch(:front)
    assert front.include?("app/javascript/controllers/x.js")
    assert front.include?("test/helpers/icons_test.rb")
    refute front.include?("test/performance/x_test.rb"), "a line of a performance test plays no reader of the browser's files"

    # Each step reads the file that breaks it.
    { ruby: "app/models/x.rb", gems: "Gemfile.lock", yarn: "yarn.lock", brakeman: "app/controllers/x_controller.rb",
      seeds: "db/seeds.rb", assets: "app/views/x.html.erb" }.each { |step, path| assert CiScope::INPUTS.fetch(step).include?(path), "#{step}: #{path}" }
    refute CiScope::INPUTS.fetch(:gems).include?("app/models/x.rb")
    refute CiScope::INPUTS.fetch(:assets).include?("app/domain/x.rb")

    perf = CiScope::Inputs.new(only: %w[app/domain db Gemfile.lock], except: %w[db/seeds.rb])
    assert perf.include?("db/migrate/1_x.rb")
    assert perf.include?("Gemfile.lock")
    refute perf.include?("db/seeds.rb")
    refute perf.include?("dbx/y.rb"), "a prefix is a folder, not the start of a name"
    refute perf.include?("app/views/x.erb")
  end

  test "a step's key moves with its command or its inputs, never with a file it does not read" do
    tree = "100644 blob aaa\tapp/domain/x.rb\n100644 blob bbb\tapp/javascript/y.js\n100644 blob ccc\tdocs/a.md\n"
    unit = CiScope::INPUTS.fetch(:unit)
    key = ->(ls_tree, command: "bin/rails test", inputs: unit) { CiScope.step_key(ls_tree, command:, inputs:) }

    assert_equal key.(tree), key.(tree.sub("bbb", "ddd")), "a line of JavaScript does not replay the unit tests"
    assert_equal key.(tree), key.(tree.sub("ccc", "ddd"))
    assert_not_equal key.(tree), key.(tree.sub("aaa", "ddd"))
    assert_not_equal key.(tree), key.(tree, command: "bin/rails test a_test.rb")
    assert_not_equal key.(tree, inputs: nil), key.(tree.sub("bbb", "ddd"), inputs: nil), "no inputs: the whole tree"
    assert_not_equal CiScope.step_key(tree, command: "x", extra: "a"), CiScope.step_key(tree, command: "x", extra: "b")
  end

  test "the unit tests that read the browser's files: those that say so, and those calling a helper that does" do
    files = {
      "test/design/tokens_test.rb" => 'File.read("app/assets/stylesheets/application.tailwind.css")',
      "test/helpers/icons_test.rb" => "assert_icon_sprite(page)",
      "test/models/user_test.rb" => "users(:ada)",
      "test/views/sprite_test.rb" => 'page.css("svg > use") # the reading rebuilds it',
      "test/javascript_bundle_test.rb" => 'File.read("app/assets/builds/application.js")',
      "test/support/icon_sprite_assertions.rb" => "def assert_icon_sprite(page)\n  File.read(\"app/assets/builds/x\")\nend"
    }
    readers = CiScope.front_readers(files.keys.grep(/_test\.rb\z/), read: files.method(:[]), helpers: [ "test/support/icon_sprite_assertions.rb" ])

    assert_equal %w[test/design/tokens_test.rb test/helpers/icons_test.rb test/javascript_bundle_test.rb], readers,
                 "neither Nokogiri's css( nor « rebuilds » reads a style sheet"
  end

  test "a green step is kept by its key" do
    Dir.mktmpdir do |dir|
      verdicts = CiScope::Verdicts.new(File.join(dir, "verdicts"))
      refute verdicts.step?("k1")

      verdicts.record_step("k1", "abc")
      assert verdicts.step?("k1")
      refute verdicts.step?("k2")
    end
  end

  # standard-de-test, Lot D : le test de rendu des leçons se rejoue quand la version des leçons, lui-même, ses fichiers piégés, ou ce qui dessine la page bouge.
  test "the lesson rendering test plays when the lessons' version, the test, or the sheet's styles and scripts change" do
    rendering = CiScope::LESSON_RENDERING_TEST
    files = [ rendering, "test/models/other_test.rb" ]
    [ "docs/contenus/VERSION", rendering, "test/fixtures/files/lecons_piegees/conforme.json",
      "app/assets/stylesheets/course_sheet.css", "app/assets/stylesheets/course_sheet/figures.css",
      "app/javascript/controllers/math_controller.js", "app/javascript/controllers/figure_controller.js", "app/javascript/lib/figures/plate.js" ].each do |path|
      assert_equal [ rendering ], CiScope.tests_for([ path ], test_files: files, read: ->(_) { "" }), path
    end
    [ "docs/contenus/progressions-2026-2027/x.json", "app/javascript/controllers/dialog_controller.js", "docs/x.md" ].each do |path|
      assert_empty CiScope.tests_for([ path ], test_files: files, read: ->(_) { "" }), path
    end
  end

  test "the lesson rendering test is re-read when the browser's files move, and its own file is a system input" do
    assert_equal [ CiScope::LESSON_RENDERING_TEST ], CiScope.front_readers([ CiScope::LESSON_RENDERING_TEST ])
    assert CiScope::INPUTS.fetch(:system).include?(CiScope::LESSON_RENDERING_TEST)
    refute CiScope::INPUTS.fetch(:unit).include?(CiScope::LESSON_RENDERING_TEST)
  end
end
