# Pure Ruby, no Rails boot: the rules of the circuit PR → Develop → production (ADR-0158).
# pr.yml proves a pull request into Develop; promotion.yml sends the head of Develop to production.
require "minitest/autorun"
require "yaml"

class CircuitWorkflowsTest < Minitest::Test
  WORKFLOWS = File.expand_path("../../.github/workflows", __dir__)
  SECRET = /\$\{\{\s*secrets\./

  def load(name) = YAML.safe_load_file(File.join(WORKFLOWS, name), aliases: true)

  def pr = load("pr.yml")

  def promotion = load("promotion.yml")

  def runs(job) = job.fetch("steps", []).map { it["run"].to_s }.join("\n")

  def test_a_pull_request_into_develop_gets_one_status_from_the_level_of_its_change
    assert_equal [ "Develop" ], pr.fetch(true).dig("pull_request", "branches")
    jobs = pr.fetch("jobs")
    assert_equal %w[niveau controles jeux systeme complet pr], jobs.keys
    assert_includes runs(jobs["niveau"]), "ruby bin/ci-quiet --plan"
    assert_includes runs(jobs["niveau"]), "*) niveau=train", "un niveau illisible joue tout"
    assert_includes runs(jobs["controles"]), "bin/ci-quiet"
    assert_equal "1", jobs["controles"]["steps"].find { it["name"] == "bin/ci-quiet" }.dig("env", "CI_QUIET_SANS_SYSTEME")
    assert_includes runs(jobs["systeme"]), "bin/system-changed"
    assert_equal "./.github/workflows/ci.yml", jobs.dig("complet", "uses")
    assert_equal true, jobs.dig("complet", "with", "complet")
    assert_nil jobs.dig("complet", "with", "preuve"), "une PR vers Develop ne prouve pas un arbre pour la production"
    assert_equal %w[niveau controles jeux systeme complet], jobs.dig("pr", "needs")
    jobs.each { |name, job| assert job["timeout-minutes"].to_i.between?(1, 5), name unless job["uses"] }
    refute_match SECRET, File.read(File.join(WORKFLOWS, "pr.yml"))
  end

  # The data sets out of « controles » must play in « jeux », and « pr » waits for them unless the plan says there are none.
  def test_the_data_sets_of_a_pull_request_play_in_their_own_job
    jobs = pr.fetch("jobs")
    assert_equal "1", jobs["controles"]["steps"].find { it["name"] == "bin/ci-quiet" }.dig("env", "CI_QUIET_SANS_JEUX")
    assert_includes runs(jobs["niveau"]), "*) jeux=oui", "un plan illisible joue les jeux"
    parts = jobs.dig("jeux", "strategy", "matrix", "part")
    assert_equal (1..parts.size).to_a, parts
    assert_equal "datasets:${{ matrix.part }}/#{parts.size}", jobs["jeux"]["steps"].last.dig("env", "CI_GROUP")
    verdict = runs(jobs["pr"])
    base = { "NIVEAU" => "pr", "NIVEAU_RESULT" => "success", "CONTROLES" => "success", "SYSTEME" => "success", "COMPLET" => "skipped" }
    { %w[oui success] => true, %w[non skipped] => true, %w[oui skipped] => false, %w[oui failure] => false,
      %w[oui cancelled] => false, %w[non failure] => false, [ "", "skipped" ] => false }.each do |(expected, result), green|
      env = base.merge("JEUX_ATTENDUS" => expected, "JEUX" => result)
      assert_equal green, system(env, "bash", "-e", "-c", verdict, out: File::NULL), env.inspect
    end
  end

  def test_the_promotion_follows_the_deployment_of_develop_one_at_a_time
    triggers = promotion.fetch(true)
    assert_equal %w[workflow_run workflow_dispatch], triggers.keys
    assert_equal [ "Déploiement" ], triggers.dig("workflow_run", "workflows")
    assert_equal [ "Develop" ], triggers.dig("workflow_run", "branches")
    assert_equal({ "group" => "promotion", "cancel-in-progress" => false }, promotion["concurrency"])
    assert_equal({}, promotion["permissions"])
  end

  def test_the_promotion_plays_the_whole_suite_then_the_smoke_before_main
    jobs = promotion.fetch("jobs")
    assert_equal %w[candidat ci fumee production arret], jobs.keys
    assert_includes jobs.dig("candidat", "if"), "github.repository == 'Lnclassapp/App.Lnclassapp'"
    candidat = runs(jobs["candidat"])
    assert_includes candidat, "PROMOTION_SUSPENDUE"
    assert_includes candidat, 'if [ "$SUSPENDUE" = true ] && [ "$ESSAI" != true ]', "suspendue, seule la répétition part"
    assert_includes candidat, 'if [ "$behind" != 0 ]', "main en avance sur Develop arrête tout"
    assert_equal({ "sha" => "${{ needs.candidat.outputs.sha }}", "complet" => true, "preuve" => true }, jobs.dig("ci", "with"))
    assert_equal %w[candidat ci], jobs.dig("fumee", "needs")
    assert_includes runs(jobs["fumee"]), "ruby script/fumee/verifier https://develop.lnclass.com"
    assert_equal %w[candidat ci fumee], jobs.dig("production", "needs")
    assert_includes runs(jobs["production"]), "-F force=false", "main avance sans jamais réécrire"
    assert_equal "${{ failure() }}", jobs.dig("arret", "if")
    assert_equal "${{ !inputs.essai }}", jobs.dig("production", "if"), "une répétition ne touche pas main"
    assert_equal false, promotion.fetch(true).dig("workflow_dispatch", "inputs", "essai", "default")
  end

  # The key of the GitHub App reaches one step of one job, in the Environment « promotion »; no job writes anything else.
  def test_the_delivery_key_stays_in_the_production_job
    jobs = promotion.fetch("jobs")
    production = jobs["production"]
    assert_equal "promotion", production["environment"]
    assert_equal({}, production["permissions"])
    jobs.each do |name, job|
      carries = job.to_s.match?(SECRET)
      assert_equal name == "production", carries, name
    end
    assert_equal({ "issues" => "write" }, jobs.dig("arret", "permissions"))
    %w[candidat fumee].each { assert_equal({ "contents" => "read" }, jobs.dig(it, "permissions")) }
  end

  def test_no_run_interpolates_an_expression_in_the_promotion
    promotion.fetch("jobs").each_value do |job|
      job.fetch("steps", []).each { refute_includes it["run"].to_s, "${{", it["name"] || it["id"] }
    end
  end
end
