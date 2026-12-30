# Pure Ruby, no Rails boot: the rehearsal on a copy of the real base (.github/workflows/repetition.yml) holds the
# Hostinger token and the production keys, and its log is public. It starts by hand, from main, and always cleans up.
require "minitest/autorun"
require "yaml"

class RepetitionWorkflowTest < Minitest::Test
  FILE = File.expand_path("../../.github/workflows/repetition.yml", __dir__)
  SHA_PIN = %r{\A[\w.-]+/[\w.-]+(/[\w./-]+)?@[0-9a-f]{40}\z}
  SCRIPT = "python3 -I script/hostinger/repetition.py"

  def workflow = @workflow ||= YAML.safe_load_file(FILE, aliases: true)

  def jobs = workflow.fetch("jobs")

  def image = jobs.fetch("image")

  def rehearsal = jobs.fetch("repetition")

  def all_steps = jobs.values.flat_map { |job| job.fetch("steps") }

  # YAML reads the key `on` as true.
  def test_it_only_starts_by_hand_and_sends_nothing_by_default
    assert_equal [ "workflow_dispatch" ], workflow.fetch(true).keys
    mode = workflow.fetch(true).dig("workflow_dispatch", "inputs", "mode")
    assert_equal [ %w[essai repeter nettoyer], "essai" ], mode.values_at("options", "default")
  end

  def test_every_job_runs_from_main_of_this_repository
    jobs.each do |name, job|
      assert_includes job["if"], "github.repository == 'Lnclassapp/App.Lnclassapp'", name
      assert_includes job["if"], "github.ref == 'refs/heads/main'", name
      refute_includes job["if"], "||\n", name
    end
  end

  def test_permissions_are_the_least
    assert_equal({}, workflow["permissions"])
    assert_equal({ "contents" => "read", "packages" => "write" }, image["permissions"])
    assert_equal({ "contents" => "read" }, rehearsal["permissions"])
  end

  # Develop's code is built there: it must find no secret.
  def test_the_image_is_built_without_any_secret_nor_environment
    refute_match(/secrets\./, image.to_s)
    refute image.key?("environment")
  end

  def test_no_checkout_leaves_a_token_on_the_disk
    checkouts = all_steps.select { |step| step["uses"].to_s.start_with?("actions/checkout@") }

    assert_equal jobs.size, checkouts.size
    checkouts.each { |step| assert_equal false, step.dig("with", "persist-credentials") }
  end

  # deployer.py only ever serves « lnclass-node ».
  def test_the_image_has_a_name_the_production_never_serves
    assert_equal "ghcr.io/lnclassapp/lnclass-node-repetition", image.dig("env", "IMAGE")
    refute_match(/lnclass-node-repetition/, File.read(File.expand_path("../../script/hostinger/deployer.py", __dir__)))
  end

  def test_the_job_with_the_keys_runs_only_the_code_of_main
    assert_equal "production", rehearsal["environment"]
    refute rehearsal.fetch("steps").first.fetch("with").key?("ref")
    refute_match(/git checkout|docker /, rehearsal.fetch("steps").map { |step| step["run"] }.join)
  end

  def test_nothing_is_interpolated_in_a_script_and_actions_are_pinned
    all_steps.each do |step|
      refute_match(/\$\{\{/, step["run"].to_s, step["name"])
      assert_match SHA_PIN, step["uses"] if step["uses"]
    end
  end

  def test_a_run_is_never_cancelled_by_the_next_and_always_cleans_up
    assert_equal({ "group" => "repetition", "cancel-in-progress" => false }, workflow["concurrency"])
    steps = rehearsal.fetch("steps")
    sent = steps.find { |step| step["run"].to_s.include?("#{SCRIPT} \"$MODE\"") }
    cleaned = steps[steps.index(sent) + 1]

    assert_match(/\Aalways\(\)/, cleaned["if"])
    assert_equal "#{SCRIPT} nettoyer", cleaned["run"]
    assert_equal sent.dig("env", "REPETITION_RUN"), cleaned.dig("env", "REPETITION_RUN")
    assert_includes sent.dig("env", "REPETITION_RUN"), "github.run_attempt"
  end

  # The end of a job's time stops it at once; the end of a step's time lets the next one run.
  def test_the_cleaning_step_has_time_left_whatever_the_one_before_took
    scripts = rehearsal.fetch("steps").select { |step| step["run"].to_s.include?(SCRIPT) }

    assert_equal 3, scripts.count { |step| step["timeout-minutes"] }
    assert_operator rehearsal["timeout-minutes"], :>=, scripts.first(2).sum { |step| step["timeout-minutes"] } + 5
  end
end
