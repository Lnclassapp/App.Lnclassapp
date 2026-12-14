require "test_helper"
require "open3"
require "tmpdir"
require "fileutils"

# ADR-0137, amendment of 2026-12-14: a gap left by the tests of the change is checked again on the whole unit suite and
# blocks only when it stays. The script plays in a throwaway directory where `bin/rails` writes the coverage a scenario
# gives (one for the tests of the change, one for the whole suite) and `script/ci/coverage_touched` is the real one.
class UnitCoverageTest < ActiveSupport::TestCase
  SCRIPT = Rails.root.join("script/ci/unit_coverage").to_s
  FILE = "app/models/a.rb".freeze

  # part, whole: the line hits of FILE after the tests of the change, and after the whole suite (nil: no measure).
  def run_script(part:, whole:, tests: [ "test/models/a_test.rb" ], red: false)
    Dir.mktmpdir do |dir|
      FileUtils.mkdir_p(File.join(dir, "bin"))
      FileUtils.mkdir_p(File.join(dir, "script/ci"))
      %w[coverage_touched coverage_touched.rb scope.rb].each { FileUtils.cp(Rails.root.join("script/ci", it), File.join(dir, "script/ci")) }
      File.write(File.join(dir, "rails.json"), JSON.generate("part" => part, "whole" => whole, "red" => red))
      File.write(File.join(dir, "bin/rails"), <<~RUBY)
        #!/usr/bin/env ruby
        require "json"
        require "fileutils"
        scenario = JSON.parse(File.read("rails.json"))
        tests = ARGV.drop(1)
        File.open("calls.log", "a") { it.puts(tests.empty? ? "whole \#{ENV['DEFAULT_TEST_EXCLUDE']}" : "part") }
        hits = tests.empty? ? scenario["whole"] : scenario["part"]
        if hits
          FileUtils.mkdir_p("coverage")
          File.write("coverage/.resultset.json", JSON.generate("unit" => { "coverage" => { "\#{Dir.pwd}/#{FILE}" => { "lines" => hits, "branches" => {} } } }))
        end
        exit(scenario["red"] ? 1 : 0)
      RUBY
      FileUtils.chmod("+x", File.join(dir, "bin/rails"))
      system("git", "init", "-q", dir, out: File::NULL)
      stdout, status = Open3.capture2(SCRIPT, "note", FILE, "--", *tests, chdir: dir, err: File::NULL)
      calls = File.exist?(File.join(dir, "calls.log")) ? File.readlines(File.join(dir, "calls.log"), chomp: true) : []
      return [ status.success?, stdout, calls ]
    end
  end

  test "covered by the tests of the change: green, the whole suite does not run" do
    green, _, calls = run_script(part: [ 1, 1 ], whole: nil)

    assert green
    assert_equal [ "part" ], calls
  end

  test "a gap the whole suite covers is a false positive: green" do
    green, stdout, calls = run_script(part: [ 1, 0 ], whole: [ 1, 1 ])

    assert green, stdout
    assert_equal "part", calls.first
    assert_match(/\Awhole test\/\{system/, calls.last, "the whole suite leaves the guards out, as bin/ci does")
    assert_includes stdout, "la suite entière joue chaque ligne"
  end

  test "a gap the whole suite confirms blocks" do
    green, stdout, = run_script(part: [ 1, 0 ], whole: [ 1, 0 ])

    refute green
    assert_includes stdout, "écart confirmé"
  end

  test "without a test of the change, the whole suite measures the touched files" do
    green, _, calls = run_script(part: nil, whole: [ 1, 0 ], tests: [])

    refute green
    assert_equal 1, calls.size
    assert_match(/\Awhole /, calls.first)
  end

  test "red tests stay red and do not replay the whole suite" do
    green, _, calls = run_script(part: [ 1, 0 ], whole: [ 1, 1 ], red: true)

    refute green
    assert_equal [ "part" ], calls
  end

  test "no measure is never clean" do
    green, = run_script(part: nil, whole: nil)

    refute green
  end

  # The whole suite of the confirmation is the one bin/ci plays: the same exclusion as config/ci.rb.
  test "the exclusion of the whole suite is that of config/ci.rb" do
    exclusion = File.read(SCRIPT)[/WHOLE_SUITE_EXCLUDE = "([^"]+)"/, 1]

    assert_includes File.read(Rails.root.join("config/ci.rb")), %(guards_excluded = "#{exclusion}")
  end
end
