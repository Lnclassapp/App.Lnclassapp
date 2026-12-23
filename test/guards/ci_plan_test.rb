# Pure Ruby, no Rails boot: bin/ci is one list of steps, played whole by the jobs of the GitHub workflow
# (feuille-de-route §2, garde-fou n° 4; ADR-0064, ADR-0069). The rules that keep the GitHub minutes within the quota
# and every job under five minutes (ADR-0107) fail here, in the lint group, before any test runs.
require "minitest/autorun"
require "yaml"
require "json"
require "fileutils"
require "open3"
require "tmpdir"
load File.expand_path("../../config/ci.rb", __dir__) unless defined?(CI_PLAN)

class CiPlanTest < Minitest::Test
  GITHUB = File.expand_path("../../.github", __dir__)
  WORKFLOW = File.join(GITHUB, "workflows/ci.yml")
  # ADR-0069 §9, ADR-0107 : the jobs that play bin/ci, side by side; « unit » is a matrix of group lists drawn by
  # « plan », « system » a matrix of SYSTEM_PARTS parts. No job runs longer than JOB_MINUTES (the owner's ceiling).
  TEST_JOBS = %w[unit system].freeze
  SYSTEM_PARTS = 6
  # Chantiers ci-unit-en-parts and ci-train-rapide: the unit suite in four parts (train du 2026-12-10 : trois parts dépassaient 5 minutes),
  # their coverage merged by « coverage ».
  UNIT_PARTS = 4
  PERF_PARTS = 2
  DATASET_PARTS = 4
  JOB_MINUTES = 5

  def workflow = YAML.safe_load_file(WORKFLOW, aliases: true)

  def jobs = workflow.fetch("jobs")

  # YAML reads the key `on` as true.
  def triggers = workflow.fetch(true)

  def steps(job) = jobs.fetch(job).fetch("steps")

  def bin_ci(job) = steps(job).find { it["run"] == "bin/ci" }

  DATASETS_WORKFLOW = File.join(GITHUB, "workflows/jeux-de-donnees.yml")
  PERF_WORKFLOW = File.join(GITHUB, "workflows/perf-import.yml")

  def parts_script = steps("plan").find { it["id"] == "parts" }["run"]

  # The parts of « unit » that « plan » writes, the same for every run.
  def unit_parts = JSON.parse(parts_script[/unit=(\[[^']*\])'/, 1])

  # The titles bin/ci plays for a selection, Setup left out.
  def titles(selection) = CI_PLAN.steps_for(selection).drop(1).map(&:title)

  # ADR-0069 §9 : « plan » decides, the parts of « unit » and « system » play bin/ci side by side, « ci » is the one
  # status the branches wait for. The only matrices are the parts of « unit » and « system ».
  def test_plan_decides_the_test_jobs_play_bin_ci_and_ci_gives_the_verdict
    assert_equal %w[plan unit coverage system lecons ci], jobs.keys
    jobs.each do |name, job|
      assert_equal name, job["name"].to_s.split.first, "le job « #{name} » porte son nom"
      assert_nil job["strategy"], "pas de matrice : #{name}" unless (TEST_JOBS + %w[lecons]).include?(name)
    end
    TEST_JOBS.each do |name|
      assert_equal "plan", jobs.dig(name, "needs")
      assert_equal 1, steps(name).count { it["run"] == "bin/ci" }, "« #{name} » lance bin/ci une fois"
    end
    assert_equal %w[plan unit coverage system lecons], jobs.dig("ci", "needs")
    %w[plan coverage ci lecons].each { |name| assert_nil bin_ci(name), "« #{name} » ne joue pas bin/ci" }
  end

  # standard-de-test (Lot D) : the lessons are rendered in parts of 5 minutes at most, one process per part (several
  # processes deadlock PostgreSQL on the shared referential), and the verdict waits for them.
  def test_the_lessons_are_rendered_in_parts_of_five_minutes_one_process_each
    lecons = jobs["lecons"]
    assert_equal "plan", lecons["needs"]
    assert_equal 5, lecons["timeout-minutes"]
    assert_equal "${{ fromJSON(needs.plan.outputs.lecons_parts) }}", lecons.dig("strategy", "matrix", "part")
    assert_equal false, lecons.dig("strategy", "fail-fast")
    assert_includes jobs.dig("plan", "outputs", "lecons_parts"), "steps.changes.outputs.lecons_parts"
    assert_includes steps("plan").map { it["run"].to_s }.join("\n"), "parts=1", "une seule part"
    run = steps("lecons").map { it["run"].to_s }.join("\n")
    assert_includes run, "PARALLEL_WORKERS=1 bin/rails test test/system/catalog/lesson_rendering_test.rb"
    env = steps("lecons").find { it.dig("env", "LECONS_PART") }["env"]
    assert_equal "${{ matrix.part }}/${{ needs.plan.outputs.lecons_n }}", env["LECONS_PART"]
    assert_equal "${{ needs.plan.outputs.lecons_files }}", env["LECONS"], "la liste vient de « plan » (des chemins, ou « tout » quand toutes les leçons sont candidates)"
  end

  # Chantier ci-lecons-rendu, lot B (décision du porteur du 2026-11-12) : un train qui touche aux écrans prend toutes les
  # leçons pour candidates (« tout ») ; sinon une nouvelle version des leçons (tout), sinon les témoins. Puis 5 au plus, au hasard, en 1 part.
  SCREENS = "^(app/(views|javascript|assets|helpers)/|app/controllers/catalog/|app/infrastructure/(queries|repositories)/catalog/|" \
            'app/domain/(entities|use_cases|dtos)/catalog/|package\.json$|yarn\.lock$|test/system/catalog/lesson_rendering_test\.rb$)'

  def test_a_train_renders_five_lessons_at_most_drawn_at_random
    changes = steps("plan").find { it["id"] == "changes" }["run"]

    assert_includes changes, "screens='#{SCREENS}'", "l'expression des écrans, nommée"
    assert_includes changes, 'grep -m1 -E "$screens"'
    assert_includes changes, "lecons_files=tout", "les écrans changés : toutes les leçons téléchargées sont candidates"
    draw = "shuf -n 5"
    assert_includes changes, draw, "5 leçons au plus, au hasard"
    assert_includes changes, "parts=1"
    assert_operator changes.index(draw), :<, changes.index('echo "lecons_files=$lecons_files"')
    assert_operator changes.index("$screens"), :<, changes.index(draw), "le tirage vient après le choix des candidates"
  end

  # ADR-0069 §9 : the two jobs add up to bin/ci but the import performance tests (ADR-0039), every other group once,
  # nothing twice. Since 2026-12-14 the import performance plays weekly on Develop (perf-import.yml), in PERF_PARTS
  # parts. The unit suite plays in UNIT_PARTS parts, every file in one part only.
  def test_the_two_jobs_add_up_to_bin_ci_but_the_performance_tests
    assert_equal "${{ fromJSON(needs.plan.outputs.unit) }}", jobs.dig("unit", "strategy", "matrix", "groups")
    assert_equal "${{ matrix.groups }}", bin_ci("unit").dig("env", "CI_GROUP")
    assert_equal (1..SYSTEM_PARTS).to_a, jobs.dig("system", "strategy", "matrix", "part")
    assert_equal "system:${{ matrix.part }}/#{SYSTEM_PARTS}", bin_ci("system").dig("env", "CI_GROUP")
    split = CI_PLAN.split("system", SYSTEM_PARTS)
    assert_equal CiPlan.files("test/system/**/*_test.rb").sort, split.flatten.sort, "chaque fichier système dans une part, une seule"
    (1..UNIT_PARTS).each { assert_includes unit_parts, "unit:#{it}/#{UNIT_PARTS}", "la suite unitaire, seule dans sa part" }
    refute unit_parts.any? { it.start_with?("perf", "datasets") }, "la perf des imports et les jeux de données ont quitté le train"
    assert_equal CI_PLAN.steps_for("perf").last.command.scan(%r{test/performance/\S+_test\.rb}).uniq.sort, CI_PLAN.split("perf", PERF_PARTS).flatten.sort
    full = unit_parts.join(",")
    groups = ->(selection) { selection.split(",").map { it.sub(/:.*/, "") }.uniq }
    whole = ->(selection) { titles(selection).map { it.sub(%r{ \d+/\d+\z}, "") }.uniq }

    assert_equal CI_PLAN.groups.keys.sort - %w[datasets perf], (groups.(full) + [ "system" ]).sort, "chaque groupe une fois, sauf les hebdomadaires"
    assert_equal (titles(nil) - titles("perf") - titles("datasets")).sort, (whole.(full) + titles("system")).sort
  end

  # Decision of the owner, 2026-12-23: the tests of the data sets play once a week on the head of Develop, every file in
  # one part, under five minutes each; a red run opens an issue, since nobody waits for it.
  def test_the_data_sets_play_weekly_on_develop_and_a_red_run_opens_an_issue
    weekly = YAML.safe_load_file(DATASETS_WORKFLOW, aliases: true)
    job = weekly.dig("jobs", "jeux")

    assert_equal %w[schedule workflow_dispatch], weekly.fetch(true).keys
    assert_equal (1..DATASET_PARTS).to_a, job.dig("strategy", "matrix", "part")
    assert_equal false, job.dig("strategy", "fail-fast")
    weekly["jobs"].each { |name, it| assert it["timeout-minutes"].to_i.between?(1, JOB_MINUTES), name }
    assert_equal "Develop", job["steps"].find { it["uses"].to_s.start_with?("actions/checkout") }.dig("with", "ref")
    assert_equal "datasets:${{ matrix.part }}/#{DATASET_PARTS}", job["steps"].find { it["run"] == "bin/ci" }.dig("env", "CI_GROUP")
    files = CiPlan.files("test/db/seeds/**/*_test.rb").sort
    refute_empty files
    assert_equal files, CI_PLAN.split("datasets", DATASET_PARTS).flatten.sort
    unit = CI_PLAN.steps_for("unit:1/1").last.command
    assert_includes unit[/DEFAULT_TEST_EXCLUDE='([^']+)'/, 1], "db/seeds/**/*", "la suite unitaire ne les joue plus"

    alert = weekly.dig("jobs", "alerte")
    assert_equal [ "jeux", { "issues" => "write" } ], alert.values_at("needs", "permissions")
    # A part out of time is « cancelled », which failure() does not see.
    assert_equal "${{ !cancelled() && needs.jeux.result != 'success' && needs.jeux.result != 'skipped' }}", alert["if"]
    alert["steps"].each { refute_includes it["run"].to_s, "${{" }
  end

  # Locally, the data sets play only for a change of theirs, on GitHub always, and when git cannot compare.
  def test_the_data_sets_play_locally_only_when_they_change
    datasets = CI_PLAN.steps_for("datasets").last.command

    in_repository do |repo|
      assert_includes run_perf(datasets, repo), "Data sets skipped locally"
      assert_played run_perf(datasets, repo, "GITHUB_ACTIONS" => "true"), "sur GitHub, ils jouent"
      FileUtils.mkdir_p(File.join(repo, "db/seeds"))
      File.write(File.join(repo, "db/seeds/x.rb"), "x")
      git(repo, "add", "-A")
      assert_played run_perf(datasets, repo), "un jeu changé les joue"
      git(repo, "rm", "-q", "-f", "--cached", "db/seeds/x.rb")
      git(repo, "update-ref", "-d", "refs/remotes/origin/Develop")
      assert_played run_perf(datasets, repo), "sans origin/Develop, ils jouent"
    end
  end

  # Decision of the owner, 2026-12-14: the import performance plays once a week on the head of Develop, every part,
  # under five minutes each, on PostgreSQL of the image, never on a pull request.
  def test_the_import_performance_plays_weekly_on_develop
    perf = YAML.safe_load_file(PERF_WORKFLOW, aliases: true)
    job = perf.fetch("jobs").fetch("perf")

    assert_equal %w[schedule workflow_dispatch], perf.fetch(true).keys
    assert_equal (1..PERF_PARTS).to_a, job.dig("strategy", "matrix", "part")
    assert_equal false, job.dig("strategy", "fail-fast")
    assert job["timeout-minutes"].to_i.between?(1, JOB_MINUTES)
    assert_equal "Develop", job["steps"].find { it["uses"].to_s.start_with?("actions/checkout") }.dig("with", "ref")
    run = job["steps"].find { it["run"] == "bin/ci" }
    assert_equal "perf:${{ matrix.part }}/#{PERF_PARTS}", run.dig("env", "CI_GROUP")
    postgres = job["steps"].index { it["name"] == "PostgreSQL of the image" }
    assert postgres && postgres < job["steps"].index(run)
  end

  # ADR-0024, chantier ci-unit-en-parts : the unit suite in parts leaves no test out, and the coverage still measures
  # the whole suite. The parts play every file the whole run plays, each once; a part measures under its
  # own name; « coverage » merges exactly UNIT_PARTS results and reports the figure (ADR-0158: no threshold).
  def test_the_unit_parts_play_the_whole_suite_and_coverage_reports_their_merge
    whole = CI_PLAN.steps_for("unit").last.command
    excluded = whole[/DEFAULT_TEST_EXCLUDE='([^']+)'/, 1]
    suite = (CiPlan.files("test/**/*_test.rb") - CiPlan.files(excluded)).sort
    parts = (1..UNIT_PARTS).map { CI_PLAN.steps_for("unit:#{it}/#{UNIT_PARTS}").last.command }

    assert_equal suite, parts.flat_map { it.scan(%r{test/\S+_test\.rb}) }.sort, "chaque fichier unitaire dans une part, une seule"
    assert_operator suite.size, :>, 100
    parts.each.with_index(1) do |command, part|
      assert_includes command, "env COVERAGE_PART=#{part}/#{UNIT_PARTS} bin/rails test "
      refute_includes command, "COVERAGE=0"
    end
    refute_includes whole, "COVERAGE_PART", "en local, la suite entière se mesure en une fois"

    helper = File.read(File.expand_path("../test_helper.rb", __dir__))
    assert_includes helper, 'command_name "unit #{part}" unless part.empty?'
    collate = File.read(File.expand_path("../../script/ci/coverage_collate", __dir__))
    [ helper, collate ].each { refute_includes it, "minimum_coverage", "la couverture globale est un rapport (ADR-0158)" }

    upload = steps("unit").find { it["uses"].to_s.start_with?("actions/upload-artifact") && it.dig("with", "name").to_s.start_with?("coverage-unit-") }
    assert_equal "startsWith(matrix.groups, 'unit:')", upload["if"]
    assert_equal true, upload.dig("with", "include-hidden-files")
    assert_equal "error", upload.dig("with", "if-no-files-found")

    coverage = jobs.fetch("coverage")
    assert_equal %w[plan unit], coverage["needs"]
    assert_equal "${{ !cancelled() && needs.plan.outputs.code == 'true' }}", coverage["if"]
    download = steps("coverage").find { it["uses"].to_s.start_with?("actions/download-artifact") }
    assert_equal "coverage-unit-*", download.dig("with", "pattern")
    assert_includes steps("coverage").map { it["run"].to_s }, "script/ci/coverage_collate #{UNIT_PARTS} \"$RUNNER_TEMP/coverage-parts\""

    verdict = steps("ci").find { it["id"] == "verdict" }["run"]
    # ADR-0158 : the global threshold is reported, no longer a gate (each PR covers its own files).
    assert_includes verdict, '[ "$COVERAGE" = success ] || echo "::warning::coverage'
    refute_match(/\[ "\$UNIT" = success \] && \[ "\$COVERAGE" = success \]/, verdict)
  end

  # ADR-0069 : 45 % of the runs were pushes that merged a tree their pull request had already tested.
  # Pull requests only, and a draft waits until it is ready for review: « plan » is skipped, so is everything after.
  # A moving head of the contents repository would change what the same tree tests (ADR-0069 §4.3): the clone names a commit.
  def test_the_contents_repository_is_read_at_a_fixed_commit
    step = steps("unit").find { it["name"] == "Contents repository (referentiel)" }
    refute_nil step, "the unit job clones the contents repository"
    assert_match(/\bCONTENUS_SHA: [0-9a-f]{40}\b/, step.fetch("env", {}).map { |k, v| "#{k}: #{v}" }.join("\n"))
    assert_includes step["run"], 'git -C "$RUNNER_TEMP/contenus" checkout --quiet "$CONTENUS_SHA"'
  end

  # ADR-0158 : a hotfix (pull request into main) triggers it; the promotion and pr.yml call it.
  def test_the_workflow_runs_on_a_hotfix_or_when_called
    assert_equal %w[pull_request workflow_call], triggers.keys
    assert_includes triggers.dig("pull_request", "types"), "ready_for_review"
    assert_equal %w[complet preuve sha], triggers.dig("workflow_call", "inputs").keys.sort
    assert_equal "${{ inputs.complet || (!github.event.pull_request.draft && vars.CI_ENABLED == 'true' && " \
                 "github.base_ref == 'main') }}", jobs.dig("plan", "if")
    TEST_JOBS.each { |name| assert_equal "needs.plan.outputs.code == 'true'", jobs.dig(name, "if"), name }
    assert_equal "${{ !cancelled() && needs.plan.result != 'skipped' }}", jobs.dig("ci", "if")
    jobs.each_value do |job|
      checkout = job.fetch("steps", []).find { it["uses"].to_s.start_with?("actions/checkout") }
      assert_equal "${{ inputs.sha }}", checkout.dig("with", "ref"), job["name"] if checkout
    end
  end

  # ADR-0107 : the owner's ceiling, five minutes, holds for every job: a part that grows past it turns the run red.
  def test_no_job_runs_longer_than_five_minutes
    jobs.each { |name, job| assert job["timeout-minutes"].to_i.between?(1, JOB_MINUTES), "#{name} : timeout-minutes ≤ #{JOB_MINUTES}" }
  end

  # ADR-0158 : every run plays the suite (no proof to skip it); only green test jobs publish the
  # proof the deployment of main reads, and only for the promotion or a hotfix.
  def test_only_green_test_jobs_publish_the_proof_for_the_promotion_or_a_hotfix
    plan = steps("plan")
    assert_nil plan.find { it["id"] == "proof" }, "plus de preuve qui saute la suite"
    assert_nil plan.find { it["id"] == "changes" }["if"]
    assert_equal "${{ steps.changes.outputs.code }}", jobs.dig("plan", "outputs", "code")
    refute_includes File.read(WORKFLOW), "CI_DRAW_SALT", "plus de tirage"
    refute_includes File.read(WORKFLOW), "LOCAL_PROOF"

    verdict = steps("ci").find { it["id"] == "verdict" }["run"]
    assert_match(/\[ "\$UNIT" = success \] && \[ "\$SYSTEM" = success \]/, verdict, "la preuve attend les jobs de test verts")
    publish = steps("ci").find { it.dig("with", "name").to_s.start_with?("ci-tree-") }
    assert_equal "steps.verdict.outputs.proof == 'true' && (inputs.preuve || github.base_ref == 'main')", publish["if"]
    assert_equal "ci-tree-${{ needs.plan.outputs.tree }}", publish.dig("with", "name")
    TEST_JOBS.each do |name|
      refute steps(name).any? { it.dig("with", "name").to_s.start_with?("ci-tree-") }, "« #{name} » ne publie pas de preuve"
    end
  end

  # Decision of the owner, 2026-12-14: the lessons render only when the change touches v3 lessons or the screens (or
  # its diff is unreadable); skipped, they do not hold the verdict back.
  def test_the_lessons_render_only_for_changed_lessons_or_screens
    assert_equal "needs.plan.outputs.lessons == 'true' || needs.plan.outputs.screens == 'true'", jobs.dig("lecons", "if")
    assert_equal "${{ steps.changes.outputs.screens }}", jobs.dig("plan", "outputs", "screens")
    changes = steps("plan").find { it["id"] == "changes" }["run"]
    assert_operator changes.index("screens_changed=true"), :<, changes.index("screens_changed=false"), "vrai par défaut, faux seulement sur un diff lu"
    assert_includes changes, "elif [ -n \"$files\" ]; then\n  screens_changed=false"
    assert_includes changes, 'echo "screens=$screens_changed"', "l'expression « screens » n'est pas écrasée"
    assert_includes changes, "git diff --name-only FETCH_HEAD HEAD", "une promotion compare à main"
    verdict = steps("ci").find { it["id"] == "verdict" }["run"]
    assert_includes verdict, 'if [ "$LESSONS" = true ] || [ "$SCREENS" = true ]; then'
    assert_includes verdict, '[ "$LECONS" = success ] || lecons_ok=false'
    assert_includes verdict, '[ "$lecons_ok" = true ]'
  end

  # ADR-0067 : the screen budgets seed 312 000 sessions; they run before each recette, never in bin/ci.
  def test_the_screen_budgets_stay_out_of_bin_ci
    played = CI_PLAN.steps_for(nil).map(&:command).join(" ")

    refute_empty CiPlan.files("test/performance/**/*_budget_test.rb")
    CiPlan.files("test/performance/**/*_budget_test.rb").each { refute_includes played, it }
    assert_includes played, "test/performance/catalog/import_course_tree_performance_test.rb"
  end

  # The import performance (≈ 1 min 30) plays locally only when the tree moved on the paths that can change it, always
  # on GitHub, and whenever git cannot compare. The condition is the shell one of the step, played here in a
  # throwaway repository whose `bin/rails` is replaced by `echo` : the step prints « test » when it plays.
  def test_the_import_performance_plays_under_ci_on_a_difference_or_when_git_cannot_compare
    perf = CI_PLAN.steps_for("perf").last.command

    %w[app/domain app/infrastructure app/jobs db test/performance].each do |path|
      assert_includes PERF_PATHS, path
    end
    CiPlan.files("test/performance/**/*_test.rb").grep_v(/_budget_test/).each { assert_includes perf, it }

    in_repository do |repo|
      assert_skipped run_perf(perf, repo), "un arbre identique à origin/Develop saute la perf"
      FileUtils.mkdir_p(File.join(repo, "app/views"))
      File.write(File.join(repo, "app/views/page.erb"), "x")
      git(repo, "add", "-A")
      assert_skipped run_perf(perf, repo), "un chemin hors de la liste la saute encore"
      github = run_perf(perf, repo, "GITHUB_ACTIONS" => "true")
      assert_played github, "sur GitHub, elle joue"
      CiPlan.files("test/performance/**/*_test.rb").grep_v(/_budget_test/).each { assert_includes github, it, "sur GitHub, toute la perf" }
      assert_skipped run_perf(perf, repo, "CI" => "true"), "bin/ci pose CI=true partout : CI ne distingue pas GitHub"

      FileUtils.mkdir_p(File.join(repo, "script/ci"))
      File.write(File.join(repo, "script/ci/test_timings.yml"), "x")
      git(repo, "add", "-A")
      assert_skipped run_perf(perf, repo), "les durées enregistrées du découpage ne la jouent pas"
      File.write(File.join(repo, "script/ci/plan.rb"), "x")
      git(repo, "add", "-A")
      assert_played run_perf(perf, repo), "un autre fichier de script/ci la joue"
      git(repo, "rm", "-q", "-f", "--cached", "script/ci/plan.rb", "script/ci/test_timings.yml")
      FileUtils.rm_rf(File.join(repo, "script"))

      %w[app/domain app/infrastructure app/jobs db test/performance].each do |path|
        FileUtils.mkdir_p(File.join(repo, path))
        File.write(File.join(repo, path, "touched.rb"), "x")
        git(repo, "add", "-A")
        assert_played run_perf(perf, repo), "un écart sur #{path} la joue"
        git(repo, "rm", "-q", "-f", "--cached", File.join(path, "touched.rb"))
        FileUtils.rm_f(File.join(repo, path, "touched.rb"))
      end

      # Chantier ci-rejeu-cible: a change to performance tests alone plays those tests alone.
      target, other = CiPlan.files("test/performance/**/*_test.rb").grep_v(/_budget_test/).sort.first(2)
      FileUtils.mkdir_p(File.join(repo, File.dirname(target)))
      File.write(File.join(repo, target), "x")
      git(repo, "add", "-A")
      output = run_perf(perf, repo)
      assert_match(/^test #{Regexp.escape(target)} -v$/, output, "seul le test de perf changé joue")
      refute_includes output, other
      FileUtils.mkdir_p(File.join(repo, "app/domain"))
      File.write(File.join(repo, "app/domain/touched.rb"), "x")
      git(repo, "add", "-A")
      assert_includes run_perf(perf, repo), other, "un test de perf et le code qu'il mesure : tout joue"
      git(repo, "rm", "-q", "-f", "--cached", "app/domain/touched.rb", target)
      FileUtils.rm_f([ File.join(repo, "app/domain/touched.rb"), File.join(repo, target) ])
      budget = CiPlan.files("test/performance/**/*_budget_test.rb").first
      FileUtils.mkdir_p(File.join(repo, File.dirname(budget)))
      File.write(File.join(repo, budget), "x")
      git(repo, "add", "-A")
      assert_skipped run_perf(perf, repo), "un budget d'écran seul ne joue rien : il ne tourne jamais dans bin/ci"
      git(repo, "rm", "-q", "-f", "--cached", budget)

      git(repo, "update-ref", "-d", "refs/remotes/origin/Develop")
      assert_played run_perf(perf, repo), "sans origin/Develop, elle joue (fail-safe)"
    end
  end

  # ADR-0069 : Dependabot follows the road of any change, Develop then the promotions, one grouped pull request
  # per ecosystem (17 of the 43 runs of 2026-10-01 were its eight pull requests and their merges on main).
  # bin/ci-quiet keys each step on its inputs: a name it does not know would fail there alone, not in bin/ci.
  def test_each_step_names_inputs_bin_ci_quiet_knows
    CI_PLAN.steps_for(nil).map(&:inputs).grep(Symbol).each { assert CiScope::INPUTS.key?(it), it.to_s }
  end

  def test_dependabot_targets_develop_with_one_grouped_pull_request
    updates = YAML.safe_load_file(File.join(GITHUB, "dependabot.yml")).fetch("updates")

    refute_empty updates
    updates.each do |update|
      assert_equal "Develop", update["target-branch"], update["package-ecosystem"]
      assert_equal [ [ "*" ] ], update.fetch("groups", {}).values.map { it["patterns"] }, update["package-ecosystem"]
    end
  end

  # ADR-0069 §9 : the PostgreSQL of the runner image, started before bin/ci in each test job; no service container
  # to pull and start, anywhere.
  def test_postgresql_comes_from_the_image_and_starts_before_bin_ci
    jobs.each { |name, job| assert_nil job["services"], "aucun conteneur de service : #{name}" }
    TEST_JOBS.each do |name|
      played = steps(name)
      postgres = played.index { it["name"] == "PostgreSQL of the image" }

      assert postgres && postgres < played.index { it["run"] == "bin/ci" }, "PostgreSQL démarre avant bin/ci : #{name}"
      assert_match(/systemctl start postgresql/, played[postgres]["run"])
      assert_match(/pg_isready -h 127\.0\.0\.1/, played[postgres]["run"])
    end
  end

  def test_the_split_is_deterministic_and_puts_the_longest_file_alone
    plan = CiPlan.define { sharded("demo", files: %w[a b c d]) { |files, _| step "x", files.join(" ") } }
    timings = { "a" => 10.0, "b" => 4.0, "c" => 3.0, "d" => 2.0 }

    assert_equal [ %w[a], %w[b c d] ], plan.split("demo", 2, timings:)
    assert_equal plan.split("demo", 2, timings:), plan.split("demo", 2, timings: timings.to_a.reverse.to_h)
  end

  def test_a_file_without_timing_weighs_the_median
    plan = CiPlan.define { sharded("demo", files: %w[a b c new]) { |files, _| step "x", files.join(" ") } }

    assert_equal [ %w[a], %w[b c new] ], plan.split("demo", 2, timings: { "a" => 9.0, "b" => 1.0, "c" => 2.0 })
  end

  # The import performance tests skip in the unit suite without PERF: their recorded duration (the perf group's) weighs
  # nothing in the unit split, and they still play there, in one part.
  def test_a_light_file_weighs_nothing_in_its_group_and_still_plays
    plan = CiPlan.define { sharded("demo", files: %w[a b c perf], light: %w[perf]) { |files, _| step "x", files.join(" ") } }

    assert_equal [ %w[a perf], %w[b c] ], plan.split("demo", 2, timings: { "a" => 5.0, "b" => 3.0, "c" => 2.0, "perf" => 40.0 })
    CiPlan.files("test/performance/**/*_test.rb").each { assert_includes CI_PLAN.groups["unit"].light, it }
  end

  def test_an_unknown_group_or_part_fails_loudly_instead_of_playing_nothing
    [ "lnit", "system:5/4", "system:0/4", "lint:1/2" ].each do |selection|
      assert_raises(CiPlan::SelectionError, selection) { CI_PLAN.steps_for(selection) }
    end
  end

  def test_setup_prepares_the_database_only_for_the_groups_that_use_it
    assert_equal "bin/setup --skip-server --skip-db", CI_PLAN.steps_for("lint").first.command
    assert_equal "bin/setup --skip-server", CI_PLAN.steps_for("system:1/4").first.command
    assert_equal "bin/setup --skip-server", CI_PLAN.steps_for(nil).first.command
  end

  def test_a_group_list_keeps_the_order_of_the_full_run
    assert_equal CI_PLAN.steps_for("unit,seeds").map(&:title), CI_PLAN.steps_for("seeds, unit").map(&:title)
  end

  private

  # A git hook (the pre-commit) exports GIT_DIR and GIT_INDEX_FILE: left in place, they would point every command below
  # at the real repository instead of the throwaway one.
  def clean_git_env = ENV.keys.grep(/\AGIT_/).to_h { [ it, nil ] }

  def git(repo, *args)
    Open3.capture2e(clean_git_env, "git", "-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", *args)
  end

  # A repository whose HEAD is origin/Develop, with one file under each directory of the performance paths.
  def in_repository
    Dir.mktmpdir do |repo|
      %w[app/domain app/infrastructure app/jobs db lib test/performance].each do |dir|
        FileUtils.mkdir_p(File.join(repo, dir))
        File.write(File.join(repo, dir, "base.rb"), "x")
      end
      git(repo, "init", "-q")
      git(repo, "add", "-A")
      git(repo, "commit", "-q", "-m", "base")
      git(repo, "update-ref", "refs/remotes/origin/Develop", "HEAD")
      yield repo
    end
  end

  def run_perf(command, repo, env = {})
    Open3.capture2e(clean_git_env.merge("CI" => nil, "GITHUB_ACTIONS" => nil).merge(env), "sh", "-c", command.gsub("bin/rails", "echo"), chdir: repo).first
  end

  def assert_played(output, message) = assert_match(/^test test\//, output, message)

  def assert_skipped(output, message)
    assert_match(/skipped locally/, output, message)
    refute_match(/^test test\//, output, message)
  end
end
