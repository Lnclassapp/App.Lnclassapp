require "test_helper"
require "open3"
require "tmpdir"
require "yaml"
load Rails.root.join("script/ci/rails_proof").to_s unless defined?(RailsProof)

# Décision du porteur du 2026-12-30 : les tests Rails ne tournent que si le code Rails change. Une PR vers main dont le code
# Rails est celui d'un arbre déjà prouvé publie la preuve de son propre arbre, une fois la suite TypeScript verte. Le script
# du verdict est rejoué tel qu'il est écrit dans .github/workflows/ci.yml.
class CiRailsProofTest < ActiveSupport::TestCase
  WORKFLOW = Rails.root.join(".github/workflows/ci.yml")

  def verdict_script = YAML.safe_load_file(WORKFLOW, aliases: true).dig("jobs", "ci", "steps").find { it["id"] == "verdict" }["run"]

  def verdict(**env)
    Dir.mktmpdir do |dir|
      output = File.join(dir, "output")
      FileUtils.touch(output)
      base = { "PLAN" => "success", "CODE" => "false", "UNIT" => "skipped", "COVERAGE" => "skipped", "SYSTEM" => "skipped",
               "LESSONS" => "false", "LECONS" => "skipped", "RAILS_PROVEN" => "", "JS_NEEDED" => "true", "JS" => "success",
               "GITHUB_OUTPUT" => output, "RUNNER_TEMP" => dir }
      log, status = Open3.capture2e(base.merge(env.transform_keys(&:to_s)), "bash", "-e", "-c", verdict_script)
      return { ok: status.success?, proof: File.read(output).include?("proof=true"), marker: File.exist?(File.join(dir, "ci-tree")), log: }
    end
  end

  test "no Rails change over a proven tree proves the tree" do
    result = verdict(RAILS_PROVEN: "true")

    assert result[:ok], result[:log]
    assert result[:proof], "proof=true attendu : #{result[:log]}"
    assert result[:marker], "le fichier ci-tree à publier"
  end

  test "no Rails change with green v3 lessons over a proven tree prove the tree" do
    result = verdict(RAILS_PROVEN: "true", LESSONS: "true", LECONS: "success")

    assert result[:ok], result[:log]
    assert result[:proof]
  end

  test "no Rails change whose lessons fail are red and prove nothing" do
    result = verdict(RAILS_PROVEN: "true", LESSONS: "true", LECONS: "failure")

    refute result[:ok]
    refute result[:proof]
  end

  test "Rails tests not played without a proof of their code are red and prove nothing" do
    [ "", "false" ].each do |proven|
      [ "false", "" ].each do |code|
        result = verdict(CODE: code, RAILS_PROVEN: proven)

        refute result[:ok], "CODE=#{code.inspect} RAILS_PROVEN=#{proven.inspect}"
        refute result[:proof]
      end
    end
  end

  test "the TypeScript suite is mandatory, with or without the Rails tests" do
    green = { CODE: "true", UNIT: "success", COVERAGE: "success", SYSTEM: "success", LECONS: "success" }
    [ green, { RAILS_PROVEN: "true" } ].each do |rails|
      [ "failure", "cancelled", "skipped", "" ].each do |js|
        [ "true", "" ].each do |needed|
          result = verdict(**rails, JS_NEEDED: needed, JS: js)

          refute result[:ok], "JS_NEEDED=#{needed.inspect} JS=#{js.inspect}"
          refute result[:proof]
        end
      end
    end
    assert verdict(**green, JS_NEEDED: "false", JS: "skipped")[:ok], "la PR joue la suite TypeScript elle-même"
  end

  test "code still needs every test job green to prove the tree" do
    assert verdict(CODE: "true", UNIT: "success", COVERAGE: "success", SYSTEM: "success", LECONS: "success")[:proof]
    result = verdict(CODE: "true", UNIT: "success", COVERAGE: "success", SYSTEM: "failure", LECONS: "success", RAILS_PROVEN: "true")
    refute result[:ok]
    refute result[:proof], "RAILS_PROVEN ne remplace jamais les tests du code"
  end

  # « plan » : the tree tested may prove itself only when it differs from its first parent, the head of the base, by
  # no Rails file, and that parent's tree is proven. Played on a throwaway repository, with a stand-in proof.
  class Proof
    attr_reader :asked

    def initialize(answer) = @answer = answer

    def tested?(sha)
      (@asked ||= []) << sha
      @answer
    end
  end

  def git(repo, *args)
    env = ENV.keys.grep(/\AGIT_/).to_h { [ it, nil ] }
    out, status = Open3.capture2(env, "git", "-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", *args, err: File::NULL)
    status.success? ? out : nil
  end

  # A base commit with code and documents, then the commit tested, whose first parent is the base.
  def with_promotion(changes)
    Dir.mktmpdir do |repo|
      { "app/models/a.rb" => "a", "docs/a.md" => "a", "README.md" => "a" }.each { write(repo, *it) }
      git(repo, "init", "-q")
      git(repo, "add", "-A")
      git(repo, "commit", "-q", "-m", "base")
      base = git(repo, "rev-parse", "HEAD").strip
      changes.call(repo)
      git(repo, "add", "-A")
      git(repo, "commit", "-q", "--allow-empty", "-m", "promotion")
      yield ->(*args) { git(repo, *args) }, base
    end
  end

  def write(repo, path, content)
    FileUtils.mkdir_p(File.join(repo, File.dirname(path)))
    File.write(File.join(repo, path), content)
  end

  test "TypeScript and documents alone over a proven parent are proven, asked about the parent" do
    with_promotion(->(repo) { write(repo, "docs/contenus/lecons-traitees/x/y/z.json", "{}"); write(repo, "js/a.ts", "a"); write(repo, "deploy/x.yml", "x") }) do |git, base|
      proof = Proof.new(true)

      assert RailsProof.new(git:, proof:).proven?
      assert_equal [ base ], proof.asked
    end
  end

  test "documents alone over an unproven parent are not proven" do
    with_promotion(->(repo) { write(repo, "docs/b.md", "b") }) do |git, _base|
      refute RailsProof.new(git:, proof: Proof.new(false)).proven?
    end
  end

  test "any Rails file in the difference, added, changed, deleted or moved, is never proven this way" do
    [
      ->(repo) { write(repo, "app/models/a.rb", "changed") },
      ->(repo) { write(repo, "config/x.yml", "x") },
      ->(repo) { write(repo, "db/migrate/1_x.rb", "x") },
      ->(repo) { write(repo, "nouveau-dossier/x", "x") },
      ->(repo) { write(repo, "docs/b.md", "b"); write(repo, "app/models/b.rb", "b") },
      ->(repo) { FileUtils.rm(File.join(repo, "app/models/a.rb")) },
      ->(repo) { FileUtils.mv(File.join(repo, "docs/a.md"), File.join(repo, "app/models/a.md.rb")) },
      ->(repo) { FileUtils.mv(File.join(repo, "app/models/a.rb"), File.join(repo, "docs/a.rb")) }
    ].each_with_index do |change, index|
      with_promotion(change) do |git, _base|
        proof = Proof.new(true)

        refute RailsProof.new(git:, proof:).proven?, "cas #{index}"
        assert_nil proof.asked, "la preuve n'est pas lue quand du code Rails diffère (cas #{index})"
      end
    end
  end

  test "a commit without parent, or a git that fails, proves nothing" do
    Dir.mktmpdir do |repo|
      write(repo, "docs/a.md", "a")
      git(repo, "init", "-q")
      git(repo, "add", "-A")
      git(repo, "commit", "-q", "-m", "seul")

      refute RailsProof.new(git: ->(*args) { git(repo, *args) }, proof: Proof.new(true)).proven?
    end
    refute RailsProof.new(git: ->(*) { nil }, proof: Proof.new(true)).proven?
    failing_diff = ->(*args) { args.first == "rev-parse" ? "c0ffee\n" : nil }
    refute RailsProof.new(git: failing_diff, proof: Proof.new(true)).proven?
  end

  test "a promotion is compared to the head of main it names, never to its first parent" do
    with_promotion(->(repo) { write(repo, "docs/b.md", "b") }) do |git, base|
      git.call("commit", "-q", "--allow-empty", "-m", "suite")
      proof = Proof.new(true)

      assert RailsProof.new(git:, proof:, base:).proven?
      assert_equal [ base ], proof.asked
      refute RailsProof.new(git:, proof: Proof.new(true), base: "illisible").proven?
    end
  end

  # The script reads the proof of the parent through script/ci/tested_tree, never with a cloud session's proof.
  test "the script asks GitHub through tested_tree, without local proof" do
    script = Rails.root.join("script/ci/rails_proof").read

    assert_includes script, "TestedTree.new(repository: ENV.fetch(\"GITHUB_REPOSITORY\", \"Lnclassapp/App.Lnclassapp\"),"
    refute_includes script, "local_proof"
  end

  # The wiring: « plan » fetches the parent and asks the script; the Rails tests are left out on « proven=true » alone; « ci »
  # proves the tree from that answer.
  test "plan leaves the Rails tests out only when the script says their code is proven" do
    workflow = YAML.safe_load_file(WORKFLOW, aliases: true)
    plan = workflow.dig("jobs", "plan")
    checkout = plan["steps"].find { it["uses"].to_s.start_with?("actions/checkout") }
    changes = plan["steps"].find { it["id"] == "changes" }["run"]
    verdict = workflow.dig("jobs", "ci", "steps").find { it["id"] == "verdict" }

    assert_equal 2, checkout.dig("with", "fetch-depth")
    assert_equal "${{ steps.changes.outputs.rails_proven }}", plan.dig("outputs", "rails_proven")
    assert_match(/base=\$\(git fetch --quiet origin main && git rev-parse FETCH_HEAD\) \|\| base=illisible$/, changes)
    assert_match(/^BASE_SHA="\$base" GITHUB_OUTPUT="\$script_output" script\/ci\/rails_proof \|\| true$/, changes)
    assert_match(/^if grep -qx 'proven=true' "\$script_output" 2>\/dev\/null; then\n\s+rails_proven=true\n\s+code=false\nfi$/, changes)
    assert_equal 1, changes.scan("code=false").size, "seule la preuve dispense des tests Rails"
    assert_operator changes.index("script/ci/rails_proof ||"), :<, changes.index('echo "code=$code"')
    assert_equal "${{ needs.plan.outputs.rails_proven }}", verdict.dig("env", "RAILS_PROVEN")
    assert_equal "${{ needs.js.result }}", verdict.dig("env", "JS")
  end
end
