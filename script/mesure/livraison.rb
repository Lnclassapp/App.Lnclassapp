# Read-only snapshot of the release queue. GitHub is the source of timestamps and provenance.
require "json"
require "open3"
require "time"
require "uri"

module Livraison
  WINDOW_DAYS = 14
  DAY = 24 * 60 * 60
  PROOF = /^\s*(?:-\s+)?Preuve : `bin\/ci-quiet` niveau (doc|pr|train) vert sur `([0-9a-f]{7,40})`/
  CHANTIER = %r{docs/chantiers/([a-z0-9][a-z0-9-]*)(?:/|\b)}

  def self.proof(pr)
    candidates = pr.fetch("body", "").to_s.lines.filter_map { |line| PROOF.match(line) }
    match = candidates.reverse.find { |candidate| pr.fetch("head").fetch("sha").start_with?(candidate[2]) }
    return { state: candidates.empty? ? "absente" : "obsolète" } unless match

    level, sha = match.captures
    { state: "déclarée", level:, sha:, proof: match.string.strip }
  end

  def self.chantier(pr)
    header = pr.fetch("body", "").to_s.split(/^\s*## /, 2).first
    header.to_s[CHANTIER, 1]
  end

  def self.human(pr)
    body = pr.fetch("body", "").to_s
    %w[recette_staging approbation_promotion verification_production].to_h do |field|
      value = body[/^[ \t]*(?:-[ \t]+)?#{field}[ \t]*:[ \t]*([^\r\n]+)/i, 1]&.strip
      [ field, value.nil? || value.empty? || value == "…" ? nil : value ]
    end
  end

  def self.ancestor?(sha, descendant)
    raise "SHA invalide" unless [ sha, descendant ].all? { |value| /\A[0-9a-f]{40}\z/.match?(value) }

    _, status = Open3.capture2("git", "merge-base", "--is-ancestor", sha, descendant)
    return status.success? if [ 0, 1 ].include?(status.exitstatus)

    raise "Historique Git incomplet pour #{sha} et #{descendant}"
  end

  class GitHub
    def initialize(repo)
      @repo = repo
    end

    def get(path, **query)
      endpoint = "repos/#{@repo}/#{path}"
      endpoint += "?#{URI.encode_www_form(query)}" unless query.empty?
      out, status = Open3.capture2("gh", "api", endpoint)
      raise "GitHub n'a pas répondu pour #{path}" unless status.success?

      JSON.parse(out)
    end

    def pages(path, field: nil, **query)
      Enumerator.new do |rows|
        (1..).each do |page|
          result = get(path, **query, per_page: 100, page:)
          items = field ? result.fetch(field) : result
          items.each { |item| rows << item }
          break if items.size < 100
        end
      end
    end
  end

  def self.train_metrics(runs, github, recent_trains)
    eligible, unlinked = runs.partition { |run| run.fetch("pull_requests", []).any? }
    by_pr = eligible.flat_map do |run|
      run.fetch("pull_requests").filter_map { |pr| [ pr.fetch("number"), run ] if recent_trains.include?(pr.fetch("number")) && pr.dig("base", "ref") == "Staging" }
    end.group_by(&:first)
    trains = by_pr.sort.map do |number, entries|
      run = entries.map(&:last).min_by { |item| [ item.fetch("created_at"), item.fetch("id") ] }
      first = if run.fetch("run_attempt", 1) > 1
        github.get("actions/runs/#{run.fetch('id')}/attempts/1")
      else
        run
      end
      { number:, attempt_started_at: first["run_started_at"], conclusion: first["conclusion"], url: run["html_url"] }
    end
    finished = trains.count { |train| train[:conclusion] }
    { green: trains.count { |train| train[:conclusion] == "success" }, finished:, unlinked_runs: unlinked.size, trains: }
  end

  def self.wait_metrics(prs, deployments, now, ancestor)
    unlabelled = prs.count { |pr| !chantier(pr) && Time.iso8601(pr.fetch("merged_at")) <= now - DAY }
    labelled = prs.select { |pr| chantier(pr) }.group_by { |pr| chantier(pr) }
    cases = labelled.sort.filter_map do |slug, entries|
      pr = entries.max_by { |item| item.fetch("merged_at") }
      merged = Time.iso8601(pr.fetch("merged_at"))
      next if merged > now - DAY

      release = deployments.find do |run|
        Time.iso8601(run.fetch("updated_at")) >= merged && ancestor.call(pr.fetch("merge_commit_sha"), run.fetch("head_sha"))
      end
      age = (release ? Time.iso8601(release.fetch("updated_at")) : now) - merged
      { chantier: slug, pr: pr.fetch("number"), merged_at: pr.fetch("merged_at"), deployed_at: release&.fetch("updated_at"),
        age_hours: (age / 3600).round(2), over_24h: age > DAY, release_url: release&.fetch("html_url") }
    end
    { over_24h: cases.count { |item| item[:over_24h] }, measured: cases.size, unlabelled_prs: unlabelled, cases: }
  end

  def self.collect(github, now: Time.now.utc, ancestor: method(:ancestor?))
    since = (now - WINDOW_DAYS * DAY).iso8601
    prs = github.pages("pulls", state: "all", sort: "updated", direction: "desc")
      .take_while { |pr| pr.fetch("updated_at") >= since }
    ci = github.pages("actions/workflows/ci.yml/runs", field: "workflow_runs", created: ">=#{since}", event: "pull_request").to_a
    deployments = github.pages("actions/workflows/deploiement.yml/runs", field: "workflow_runs", created: ">=#{since}").to_a
    production = deployments.select { |run| run.values_at("event", "head_branch", "conclusion") == %w[push main success] }
      .sort_by { |run| run.fetch("updated_at") }
    develop = prs.select { |pr| pr.dig("base", "ref") == "Develop" }
    trains = prs.select { |pr| pr.dig("base", "ref") == "Staging" && pr.fetch("created_at") >= since }
    {
      collected_at: now.iso8601, since:, train: train_metrics(ci, github, trains.map { |pr| pr.fetch("number") }),
      wait: wait_metrics(develop.select { |pr| pr["merged_at"].to_s >= since }, production, now, ancestor),
      deployments: deployments.map do |run|
        run.slice("head_branch", "head_sha", "event", "status", "conclusion", "created_at", "run_started_at", "updated_at", "html_url")
      end,
      prs: prs.map do |pr|
        { number: pr.fetch("number"), url: pr.fetch("html_url"), base: pr.dig("base", "ref"), head: pr.dig("head", "sha"),
          state: pr.fetch("state"), opened_at: pr.fetch("created_at"), updated_at: pr.fetch("updated_at"),
          merged_at: pr["merged_at"], merge_sha: pr["merge_commit_sha"],
          proof: proof(pr), human: human(pr) }
      end
    }
  end

  def self.summary(snapshot)
    train = snapshot.fetch(:train)
    wait = snapshot.fetch(:wait)
    pending = snapshot.fetch(:prs).count { |pr| pr[:base] == "Develop" && pr[:state] == "open" && pr.dig(:proof, :state) != "déclarée" }
    <<~MARKDOWN
      ## Livraison Lnclass

      Observation du #{snapshot.fetch(:since)} au #{snapshot.fetch(:collected_at)} (Abidjan / UTC).

      | Indicateur | Résultat |
      |---|---:|
      | Trains verts au premier passage | #{train.fetch(:green)} / #{train.fetch(:finished)} |
      | Exécutions CI sans PR associée | #{train.fetch(:unlinked_runs)} |
      | Chantiers ayant attendu plus de 24 h | #{wait.fetch(:over_24h)} / #{wait.fetch(:measured)} |
      | PR fusionnées sans chantier identifiable, hors du calcul | #{wait.fetch(:unlabelled_prs)} |
      | PR Develop ouvertes sans preuve déclarée sur leur tête | #{pending} |

      Le détail JSON indique les horodatages, les SHA et les validations humaines déclarées.
    MARKDOWN
  end
end

if $PROGRAM_NAME == __FILE__
  snapshot = Livraison.collect(Livraison::GitHub.new(ENV.fetch("GITHUB_REPOSITORY")))
  File.write(ARGV.fetch(0), JSON.pretty_generate(snapshot) + "\n")
  puts Livraison.summary(snapshot)
end
