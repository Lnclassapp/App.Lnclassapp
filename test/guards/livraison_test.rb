require "minitest/autorun"
require "yaml"
require_relative "../../script/mesure/livraison"

class LivraisonTest < Minitest::Test
  HEAD = "a" * 40
  OTHER = "b" * 40

  FakeGitHub = Struct.new(:responses) do
    def get(path, **) = responses.fetch(path)

    def pages(path, **) = responses.fetch(path).each
  end

  def test_proof_is_only_current_when_its_sha_matches_the_head
    pr = { "head" => { "sha" => HEAD }, "body" => "- Preuve : `bin/ci-quiet` niveau pr vert sur `bbbbbbbb`" }

    assert_equal "obsolète", Livraison.proof(pr).fetch(:state)
    assert_equal "absente", Livraison.proof(pr.merge("body" => "")).fetch(:state)
    assert_equal({ state: "déclarée", level: "pr", sha: "aaaaaaaa",
                   proof: "- Preuve : `bin/ci-quiet` niveau pr vert sur `aaaaaaaa`" },
                 Livraison.proof(pr.merge("body" => pr.fetch("body").sub("bbbbbbbb", "aaaaaaaa"))))
  end

  def test_a_retried_green_train_keeps_its_original_failure
    pr = { "number" => 42, "base" => { "ref" => "Staging" } }
    actions = [
      { "id" => 1, "created_at" => "2026-12-02T16:00:00Z", "run_attempt" => 2, "conclusion" => "success", "pull_requests" => [ pr ] },
      { "id" => 2, "created_at" => "2026-12-02T16:12:00Z", "conclusion" => "success", "pull_requests" => [ pr ] },
      { "id" => 3, "created_at" => "2026-12-02T16:30:00Z", "conclusion" => "success" }
    ]
    github = FakeGitHub.new({ "actions/runs/1/attempts/1" => { "conclusion" => "failure" } })
    tally = Livraison.train_metrics(actions, github, [ 42 ])

    assert_equal [ 0, 1, 1 ], tally.values_at(:green, :finished, :unlinked_runs)
    assert_equal "failure", tally.fetch(:trains).first.fetch(:conclusion)
  end

  def test_wait_uses_latest_merge_of_each_mature_chantier_and_a_containing_deployment
    now = Time.iso8601("2026-12-03T16:00:00Z")
    prs = [
      merge(1, "fiches", "2026-11-29T16:00:00Z", OTHER),
      merge(2, "fiches", "2026-12-01T16:00:00Z", HEAD),
      merge(3, "nouveau", "2026-12-03T08:00:00Z", OTHER),
      merge(4, "en-attente", "2026-11-30T16:00:00Z", OTHER),
      merge(5, nil, "2026-11-30T16:00:00Z", OTHER)
    ]
    releases = [
      { "updated_at" => "2026-12-01T17:00:00Z", "head_sha" => "other", "html_url" => "irrelevant" },
      { "updated_at" => "2026-12-02T13:00:00Z", "head_sha" => "contains-fiches", "html_url" => "run" }
    ]
    tally = Livraison.wait_metrics(prs, releases, now, ->(sha, release) { sha == HEAD && release == "contains-fiches" })

    assert_equal [ 1, 2, 1 ], tally.values_at(:over_24h, :measured, :unlabelled_prs)
    fiches = tally.fetch(:cases).find { |item| item[:chantier] == "fiches" }
    assert_equal [ 2, 21.0, "run" ], fiches.values_at(:pr, :age_hours, :release_url)
  end

  def test_workflow_is_read_only_and_only_scheduled_or_manual
    doc = YAML.load_file(File.expand_path("../../.github/workflows/suivi-livraison.yml", __dir__))
    triggers = doc.fetch("on") { doc.fetch(true) }

    assert_equal %w[schedule workflow_dispatch], triggers.keys.sort
    assert_equal [ "read" ], doc.fetch("permissions").values.uniq
    assert_equal false, doc.dig("jobs", "releve", "steps", 0, "with", "persist-credentials")
  end

  private

  def merge(number, slug, merged_at, sha)
    { "number" => number, "body" => slug ? "Chantier : `docs/chantiers/#{slug}/`" : "", "merged_at" => merged_at,
      "merge_commit_sha" => sha }
  end
end
