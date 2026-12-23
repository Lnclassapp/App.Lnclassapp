# Run using bin/ci — locally and on GitHub (.github/workflows/ci.yml runs this very file).
# One list of steps, one place: bin/ci and the GitHub workflow never diverge (feuille-de-route §2, garde-fou n° 4).
# Order: cheapest and most fundamental first.
#
# The steps are grouped (ADR-0064). bin/ci plays every group, in this order, locally; GitHub plays them in two
# kinds of jobs side by side, « unit » (every group but system, the unit suite in three parts) and six parts of « system »
# (ADR-0069 §9, ADR-0107: no job longer than five minutes). `CI_GROUP=<group>[,<group>…]` or a part of a sharded group
# (`system:2/4`, `unit:1/3`) plays a subset.
require_relative "../script/ci/plan"
require_relative "../script/ci/scope"

# The Yarn audit is network-bound (2 min 40 s measured locally) and its result only moves with the JS dependencies.
# GitHub (CI=true) always runs it; locally it runs only when package.json or yarn.lock differ from origin/Develop.
# Fail-safe: if git cannot compare (no origin/Develop), `system` returns false and the audit runs.
yarn_audit = ENV["CI"] || !system("git diff --quiet origin/Develop -- package.json yarn.lock", err: File::NULL)

# The paths that can move the import performance (ADR-0039): a wide list, better to play the tests for nothing than miss one.
PERF_PATHS = %w[
  app/domain app/infrastructure app/jobs db lib Gemfile.lock config/database.yml config/ci.rb
  script/ci test/performance test/test_helper.rb
].freeze
# Left out of the comparison: the recorded durations of the split move on almost every pull request
# (script/ci/record_timings) and change nothing for a local run, which never splits.
PERF_IGNORED = %w[script/ci/test_timings.yml].freeze

# The data sets (db/seeds) and their tests, out of the unit suite: they play weekly (jeux-de-donnees.yml, 2026-12-23).
DATASET_PATHS = %w[db/seeds db/seeds.rb test/db/seeds].freeze

# `bin/rails test` alone still runs the guards and the data sets, locally; bin/ci runs them once, in their own steps.
guards_excluded = "test/{system/**/*,dummy/**/*,fixtures/**/*,guards/**/*,db/seeds/**/*,domain/domain_purity}_test.rb"

CI_PLAN = CiPlan.define do
  # Golden rules, pure Ruby, no Rails boot (CLAUDE.md, conventions.md §5 and §7, ADR-0024, ADR-0064).
  group "lint" do
    step "Guard: Domain purity", "ruby -Itest test/domain/domain_purity_test.rb"
    step "Guard: HITL headers, no :nocov:, worker in Puma", "ruby -Itest test/guards/repository_rules_test.rb"
    step "Guard: CI groups add up to bin/ci", "ruby -Itest test/guards/ci_plan_test.rb"
    step "Guard: deployment workflow (no PR trigger, pinned, least privilege)", "ruby -Itest test/guards/deploiement_workflow_test.rb"
    step "Guard: circuit PR → production (pr.yml, promotion.yml)", "ruby -Itest test/guards/circuit_workflows_test.rb"
    step "Guard: System suite budget (15 s per chantier)", "ruby -Itest test/guards/system_budget_test.rb"
    step "Guard: Android shell (minSdk 28, variants, no signing key)", "ruby -Itest test/guards/android_project_test.rb"
    # conventions.md §7: the delivery is what origin/main lacks. A GitHub checkout has no origin/main: it is fetched
    # (depth 1) when missing, never otherwise, so a full local clone does not turn shallow. Without it, every migration is checked.
    step "Guard: Migrations in two steps",
         "{ git rev-parse -q --verify refs/remotes/origin/main >/dev/null || " \
         "git fetch -q --depth=1 origin main:refs/remotes/origin/main; }; ruby -Itest test/guards/migration_rules_test.rb"
    # conventions.md §2: the decision indexes are up to date, no number is taken twice, and no XXXX- decision reaches
    # Develop, Staging or main (GITHUB_BASE_REF names the target of a pull request).
    step "Guard: Decision index (numbers set at merge)", "script/docs/build_index --check"
    # ADR-0134, amended 2026-12-15: docs/contenus/lecons-traitees/ is not in the tree; it holds the lessons of the commit
    # docs/contenus/VERSION names, downloaded here when missing or of another version, and checked against its fingerprint.
    step "Guard: Lessons of docs/contenus/VERSION", "ruby script/contenus/synchroniser.rb --telecharger"

    step "Style: Ruby", "bin/rubocop", inputs: :ruby

    # hors-connexion, Lot 0: the JavaScript that holds no DOM of its own (the local store, the grader, the sync) is tested by Node's
    # own runner, no browser and no dependency; the shell does not expand `**`, node does.
    step "Tests: Node (JavaScript)", "node --test 'test/javascript/**/*.test.js'",
         inputs: CiScope::Inputs.new(only: %w[test/javascript/ app/javascript/ package.json config/ci.rb])
  end

  group "security" do
    step "Security: Gem audit", "bin/bundler-audit", inputs: :gems
    if yarn_audit
      step "Security: Yarn vulnerability audit", "yarn npm audit --all --recursive", inputs: :yarn
    else
      step "Security: Yarn vulnerability audit (skipped locally: JS dependencies unchanged since Develop)", "true", inputs: :yarn
    end
    step "Security: Brakeman code analysis", "bin/brakeman --quiet --no-pager --exit-on-warn --exit-on-error", inputs: :brakeman
  end

  # The files of the unit suite: what `bin/rails test` plays with the exclusion above.
  unit_files = CiPlan.files("test/**/*_test.rb") - CiPlan.files(guards_excluded)
  # Locally, the whole suite in one run: SimpleCov reports the coverage, no threshold (ADR-0158).
  # On GitHub, three parts of similar recorded duration (ADR-0064 §1 and ADR-0107, amended by chantiers ci-unit-en-parts
  # and ci-train-rapide):
  # each part measures its coverage under its own name (COVERAGE_PART) ; the « coverage » job merges
  # the parts (script/ci/coverage_collate) and reports the figure of the whole suite. No test is left out.
  # A part names its files, so `bin/rails test` skips test:prepare: the part builds the assets itself.
  # -v prints each test's duration: script/ci/record_timings rebuilds the timings of the split from any log.
  # The two guards above already ran: the suite leaves them out here (Rails' default exclusion, plus the guards).
  # The import performance tests skip here without PERF: they weigh nothing in this split.
  sharded "unit", files: unit_files, light: CiPlan.files("test/performance/**/*_test.rb") do |files, part|
    if part
      step "Tests: Rails (coverage reported) #{part}",
           "bin/rails test:prepare && env COVERAGE_PART=#{part} bin/rails test #{files.join(' ')} -v", inputs: :unit
    else
      step "Tests: Rails (coverage reported)",
           "env DEFAULT_TEST_EXCLUDE='#{guards_excluded}' bin/rails test", inputs: :unit
    end
  end

  # Real browser, never rack_test (configuration.md §4.3). Partial run: no threshold (§4.1).
  # -v prints each test's duration: script/ci/record_timings rebuilds the timings of the split from any log.
  # A part names its files, and `bin/rails test <files>` skips test:prepare (the asset build) and runs fewer than
  # 50 tests in a single process: the part builds the assets itself and asks for one worker per CPU.
  sharded "system", files: CiPlan.files("test/system/**/*_test.rb") do |files, part|
    if part
      step "Tests: System (headless Chrome) #{part}", "bin/check-chrome && bin/rails test:prepare && " \
           "env COVERAGE=0 PARALLEL_WORKERS=$(nproc) bin/rails test #{files.join(' ')} -v", inputs: :system
    else
      step "Tests: System (headless Chrome)", "bin/check-chrome && env COVERAGE=0 bin/rails test:system -v", inputs: :system
    end
  end

  group "seeds", db: true do
    # The seeds are then removed: single-process runs (system tests, pre-commit) share this database.
    step "Tests: Seeds", "env RAILS_ENV=test bin/rails db:seed:replant && env RAILS_ENV=test bin/rails db:truncate_all", inputs: :seeds
  end

  # ADR-0039 : bulk imports under 2 minutes. Skipped by `bin/rails test` without PERF.
  # ADR-0067 : the screen budgets (*_budget_test.rb) seed 312 000 sessions, ≈ 2 min 30 : they run before each
  # recette and in the chantiers that touch those screens, never in bin/ci.
  # Locally, the step plays only when the tree differs from origin/Develop on PERF_PATHS (the condition lives in the
  # shell command, so the title and the files stay the same for the guards and for GitHub). It plays too on GitHub
  # (GITHUB_ACTIONS: bin/ci sets CI=true on every machine, so CI never told a local run apart), and when git cannot
  # compare (fail-safe, as for the Yarn audit): `git diff --name-only` then fails.
  # When the difference is only in performance test files (a test changed, nothing it measures), only the changed
  # files of this list play (chantier ci-rejeu-cible); a screen budget alone plays nothing, as before. On GitHub, it plays weekly on Develop (perf-import.yml, 2026-12-14), no longer in the train.
  perf_files = CiPlan.files("test/performance/**/*_test.rb") - CiPlan.files("test/performance/**/*_budget_test.rb")
  sharded "perf", files: perf_files do |files, part|
    play = ->(list) { "env PERF=1 COVERAGE=0 bin/rails test #{list} -v" }
    skip = "echo 'Import performance skipped locally: nothing changed since origin/Develop in #{PERF_PATHS.join(' ')}'"
    ignored = PERF_IGNORED.map { "':(exclude)#{it}'" }.join(" ")
    only = "only=''; for f in #{files.join(' ')}; do printf '%s\\n' \"$changed\" | grep -qxF \"$f\" && only=\"$only $f\"; done; " \
           "if [ -n \"$only\" ]; then echo \"Import performance: only the changed tests:$only\"; #{play.('$only')}; else #{skip}; fi"
    step [ "Tests: Import performance", part ].compact.join(" "),
         "if [ -n \"${GITHUB_ACTIONS:-}\" ] || ! changed=$(git diff --name-only origin/Develop -- #{PERF_PATHS.join(' ')} #{ignored} 2>/dev/null); " \
         "then #{play.(files.join(' '))}; elif [ -z \"$changed\" ]; then #{skip}; " \
         "elif ! printf '%s\\n' \"$changed\" | grep -qvE '^test/performance/.+_test\\.rb$'; then #{only}; " \
         "else #{play.(files.join(' '))}; fi",
         inputs: CiScope::Inputs.new(only: PERF_PATHS, except: PERF_IGNORED)
  end

  # The data sets of Demo, Develop and the PR environments, a quarter of an hour of tests: weekly on Develop
  # (jeux-de-donnees.yml), no longer on the pull requests nor in the promotion (decision of the owner, 2026-12-23). Locally,
  # only when the tree differs from origin/Develop on DATASET_PATHS, or when git cannot compare (fail-safe).
  sharded "datasets", files: CiPlan.files("test/db/seeds/**/*_test.rb") do |files, part|
    step [ "Tests: Data sets", part ].compact.join(" "),
         "if [ -z \"${GITHUB_ACTIONS:-}\" ] && git diff --quiet origin/Develop -- #{DATASET_PATHS.join(' ')} 2>/dev/null; " \
         "then echo 'Data sets skipped locally: nothing changed since origin/Develop in #{DATASET_PATHS.join(' ')}'; " \
         "else env COVERAGE=0 PARALLEL_WORKERS=$(nproc) bin/rails test #{files.join(' ')} -v; fi",
         inputs: CiScope::Inputs.new(only: %w[app config db docs/contenus lib test/db/seeds test/support test/test_helper.rb Gemfile.lock])
  end

  # ADR-0051 : gzip ceilings, on freshly compiled assets.
  group "assets" do
    step "Assets: Budget", "yarn build && yarn build:css && bin/check-asset-budget", inputs: :assets
  end
end

# bin/ci defines CI; the guard test loads this file for CI_PLAN alone.
if defined?(CI)
  begin
    steps = CI_PLAN.steps_for(ENV["CI_GROUP"])
  rescue CiPlan::SelectionError => error
    abort "❌ #{error.message}"
  end

  CI.run(*("Continuous Integration (#{ENV['CI_GROUP']})" if ENV["CI_GROUP"].to_s.strip != "")) do
    steps.each { step it.title, it.command }
  end
end
