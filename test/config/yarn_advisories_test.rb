require "test_helper"
require "open3"
require "tempfile"

# script/ci/yarn_advisories_due names the ignored advisories to look at again; avis-yarn.yml turns them into an issue.
class YarnAdvisoriesTest < ActiveSupport::TestCase
  SCRIPT = Rails.root.join("script/ci/yarn_advisories_due").to_s
  WORKFLOW = Rails.root.join(".github/workflows/avis-yarn.yml")

  def due(today)
    Tempfile.create([ "register", ".yml" ]) do |file|
      file.write(<<~YAML)
        "1":
          package: braces
          reason: aucun correctif
          review_by: 2027-01-18
        "2":
          package: tar
          reason: outil de build
          review_by: 2027-03-01
      YAML
      file.flush
      out, status = Open3.capture2(SCRIPT, file.path, today)
      assert_predicate status, :success?
      out
    end
  end

  test "an advisory is due the day after its date, not before" do
    assert_empty due("2027-01-18")
    assert_equal "- Avis 1 (`braces`), à réexaminer depuis le 2027-01-18 : aucun correctif\n", due("2027-01-19")
    assert_equal 2, due("2027-03-02").lines.size
  end

  test "a register left with its comments alone has nothing due" do
    Tempfile.create([ "register", ".yml" ]) do |file|
      file.write("# plus aucun avis\n")
      file.flush
      out, status = Open3.capture2(SCRIPT, file.path)

      assert_predicate status, :success?
      assert_empty out
    end
  end

  test "the register of the repository is readable" do
    _, status = Open3.capture2(SCRIPT)

    assert_predicate status, :success?
  end

  test "the review runs weekly, never on a pull request, and may only write issues" do
    workflow = YAML.safe_load_file(WORKFLOW, aliases: true)
    job = workflow.fetch("jobs").fetch("reexamen")

    assert_equal %w[schedule workflow_dispatch], workflow.fetch(true).keys
    assert_equal({}, workflow["permissions"])
    assert_equal({ "contents" => "read", "issues" => "write" }, job["permissions"])
    assert job["timeout-minutes"].between?(1, 5)
    job["steps"].each { refute_includes it["run"].to_s, "${{" }
  end
end
