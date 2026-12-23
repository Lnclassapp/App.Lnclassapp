# The coverage settings, shared by the test run (test/test_helper.rb) and by the merge of the parts of the unit
# suite on GitHub (script/ci/coverage_collate): the figure is the same measure on both roads.
require "simplecov"

SimpleCov.profiles.define "lnclass" do
  load_profile "rails"
  enable_coverage :branch

  # Inherited from the "rails" profile, written out on purpose: every figure
  # depends on it. A file no test loads counts as 0 % instead of vanishing.
  # `cover` replaces the deprecated `track_files` (configuration.md §4.2).
  cover "{app,lib}/**/*.rb"

  # Rails runs tests in forked workers: each fork writes its own result,
  # merged by the parent before the threshold is checked.
  merge_subprocesses true

  group "Domaine",        "app/domain"
  group "Infrastructure", [ "app/infrastructure", "app/models", "app/jobs", "app/mailers" ]
  group "Delivery",       [ "app/controllers", "app/helpers" ]
end

module LnclassCoverage
  # ADR-0024: the target, lines AND branches, on the whole suite. Below it, a warning, never a failure (ADR-0158).
  TARGET = { line: 100, branch: 100 }.freeze

  # percents: { line: 99.98, branch: 100.0 }. The criteria below the target, as a sentence, or nil.
  def self.shortfall(percents)
    below = TARGET.select { |criterion, target| percents.fetch(criterion) < target }.keys
    return if below.empty?

    "Couverture sous la cible : #{below.map { "#{it} #{percents.fetch(it).floor(2)} % (cible #{TARGET.fetch(it)} %)" }.join(', ')}"
  end
end
