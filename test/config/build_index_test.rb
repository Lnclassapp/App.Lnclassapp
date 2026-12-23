require "test_helper"
require "open3"
require "tmpdir"

# conventions.md §2 (chantier acceleration-du-flux): a decision is numbered when its chantier merges, never when it opens.
# The script runs in a throwaway repository, a copy of its own place in this one.
class BuildIndexTest < ActiveSupport::TestCase
  SCRIPT = Rails.root.join("script/docs/build_index").to_s

  test "two pending decisions of one run get two free, distinct, consecutive numbers, in the order of their slugs" do
    in_repository do |repo|
      decision(repo, "adr/XXXX-zebre.md", "ADR-XXXX")
      decision(repo, "adr/XXXX-abeille.md", "ADR-XXXX")
      decision(repo, "udr/XXXX-ecran.md", "UDR-XXXX")
      git(repo, "add", "-A")
      git(repo, "commit", "-q", "-m", "pending")

      output, status = build_index(repo, "--number")

      assert status.success?, output
      assert_equal %w[0001-premier.md 0002-abeille.md 0003-zebre.md], decisions(repo, "adr")
      assert_equal %w[0001-ecran.md], decisions(repo, "udr")
      assert_match(/^# ADR-0002 : /, read(repo, "docs/decisions/adr/0002-abeille.md"), "son propre titre")
      assert_equal "RM docs/decisions/adr/XXXX-abeille.md -> docs/decisions/adr/0002-abeille.md\n",
                   git(repo, "status", "--porcelain", "--", "docs/decisions/adr/*abeille.md").first, "un git mv"
    end
  end

  test "the references are rewritten in every file git knows, ignored files left out" do
    in_repository do |repo|
      decision(repo, "adr/XXXX-mon-choix.md", "ADR-XXXX")
      decision(repo, "udr/XXXX-mon-ecran.md", "UDR-XXXX", adr: "[XXXX](../adr/XXXX-mon-choix.md)")
      citing = %w[docs/chantiers/x/memo.md app/x.rb config/x.yml db/x.rb test/x_test.rb CLAUDE.md .claude/skills/x/SKILL.md
                  .github/workflows/ci.yml lib/x.rb Dockerfile]
      citing.each do |path|
        write(repo, path, "[ADR-XXXX-mon-choix](../decisions/adr/XXXX-mon-choix.md), UDR-XXXX-mon-ecran, ADR-XXXX-mon-choix-bis\n")
      end
      write(repo, ".gitignore", "tmp/\n")
      write(repo, "tmp/x.md", "ADR-XXXX-mon-choix\n")

      build_index(repo, "--number")

      citing.each do |path|
        assert_equal "[ADR-0002](../decisions/adr/0002-mon-choix.md), UDR-0001, ADR-XXXX-mon-choix-bis\n", read(repo, path), path
      end
      assert_equal "ADR-XXXX-mon-choix\n", read(repo, "tmp/x.md"), "un fichier ignoré par git"
      assert_includes read(repo, "docs/decisions/udr/README.md"), "| [0002](../adr/0002-mon-choix.md) |", "l'ADR lié de l'UDR"
    end
  end

  test "the index lists the numbered decisions; a decision already numbered does not move" do
    in_repository do |repo|
      decision(repo, "adr/XXXX-mon-choix.md", "ADR-XXXX")
      before = read(repo, "docs/decisions/adr/0001-premier.md")

      build_index(repo, "--number")

      assert_equal before, read(repo, "docs/decisions/adr/0001-premier.md")
      assert_includes read(repo, "docs/decisions/adr/README.md"), "| [0002](./0002-mon-choix.md) | mon-choix |"
      assert build_index(repo, "--check").last.success?, "l'index est à jour"
    end
  end

  test "--check refuses a pending decision on Develop, Staging and main, and accepts it on a chantier branch" do
    in_repository do |repo|
      decision(repo, "adr/XXXX-mon-choix.md", "ADR-XXXX")
      git(repo, "add", "-A")
      git(repo, "commit", "-q", "-m", "x")

      assert build_index(repo, "--check").last.success?, "branche de chantier"
      %w[Develop Staging main].each do |branch|
        git(repo, "checkout", "-q", "-B", branch)
        output, status = build_index(repo, "--check")

        assert_not status.success?, branch
        assert_includes output, "docs/decisions/adr/XXXX-mon-choix.md"
        assert_includes output, "script/docs/build_index --number"
      end
      git(repo, "checkout", "-q", "-B", "refactor/x")
      assert_not build_index(repo, "--check", "GITHUB_BASE_REF" => "Staging").last.success?, "une PR vers Staging"
      git(repo, "checkout", "-q", "--detach")
      assert_not build_index(repo, "--check").last.success?, "une tête détachée, branche inconnue"
      assert build_index(repo, "--check", "GITHUB_REF_NAME" => "refactor/x").last.success?, "nommée par GitHub"
    end
  end

  test "a number taken twice is refused, by --check and by --number" do
    in_repository do |repo|
      decision(repo, "adr/0001-autre.md", "ADR-0001")
      decision(repo, "adr/XXXX-mon-choix.md", "ADR-XXXX")

      %w[--check --number].each do |option|
        output, status = build_index(repo, option)

        assert_not status.success?, option
        assert_includes output, "ADR-0001 taken twice", option
      end
      assert_equal %w[0001-autre.md 0001-premier.md XXXX-mon-choix.md], decisions(repo, "adr"), "rien n'a bougé"
    end
  end

  test "an ADR and an UDR sharing a slug stop the run, before any rename" do
    in_repository do |repo|
      decision(repo, "adr/XXXX-meme.md", "ADR-XXXX")
      decision(repo, "udr/XXXX-meme.md", "UDR-XXXX")
      output, status = build_index(repo, "--number")

      assert_not status.success?
      assert_includes output, "share the slug meme"
      assert_equal %w[0001-premier.md XXXX-meme.md], decisions(repo, "adr")
    end
  end

  test "a rename that fails stops the run, with the references of the decisions already numbered rewritten" do
    in_repository do |repo|
      decision(repo, "adr/XXXX-a.md", "ADR-XXXX")
      decision(repo, "adr/XXXX-b.md", "ADR-XXXX")
      git(repo, "add", "docs/decisions/adr/XXXX-b.md")
      git(repo, "commit", "-q", "-m", "b")
      write(repo, "docs/x.md", "ADR-XXXX-a, ADR-XXXX-b\n")
      write(repo, ".git/index.lock", "")

      output, status = build_index(repo, "--number")

      assert_not status.success?
      assert_includes output, "git mv docs/decisions/adr/XXXX-b.md failed"
      assert_equal "ADR-0002, ADR-XXXX-b\n", read(repo, "docs/x.md")
    end
  end

  test "the chantiers index lists each folder from its fiche or memo header, in alphabetical order, the template left out" do
    in_repository do |repo|
      memo(repo, "zeta", "# Memo — Zêta | bis", "livré ([#483](https://x/483) vers `Develop`, 2026-11-05), clos", "feature", "2026-11-05")
      memo(repo, "alpha", "# Alpha", "**En cours** — lots 1 et 2 livrés", nil, "2026-10-01", type_row: "Type")
      memo(repo, "beta", "# Memo — Ancien", "en cours", "feature", "2026-10-01")
      write(repo, "docs/chantiers/beta/fiche.md", "# Fiche — Bêta\n\n| | |\n|---|---|\n| **Type de cycle** | bugfix |\n| **Statut** | cadrage |\n| **Ouvert le** | 2026-12-23 |\n")
      write(repo, "docs/chantiers/_TEMPLATE/fiche.md", "# Fiche — Modèle\n")
      write(repo, "docs/chantiers/sans-memo/journal.md", "# Journal\n")
      assert_not build_index(repo, "--check").last.success?, "un chantier ajouté rend l'index périmé"

      build_index(repo)

      assert_equal <<~MD, read(repo, "docs/chantiers/README.md")
        <!-- chantiers:start -->
        | Chantier | Statut | Type | Ouvert le | Sujet |
        |---|---|---|---|---|
        | [`alpha`](alpha/memo.md) | en cours | — | 2026-10-01 | Alpha |
        | [`beta`](beta/fiche.md) | cadrage | bugfix | 2026-12-23 | Bêta |
        | [`sans-memo`](sans-memo/) | pas de fiche | — | — | — |
        | [`zeta`](zeta/memo.md) | livré | feature | 2026-11-05 | Zêta \\| bis |
        <!-- chantiers:end -->
      MD
      assert build_index(repo, "--check").last.success?
    end
  end

  test "a memo without a Statut row is listed with a dash, and named on stderr" do
    in_repository do |repo|
      write(repo, "docs/chantiers/casse/memo.md", "# Memo — Cassé\n\n| **Ouvert le** | 2026-11-05 |\n")

      output, status = build_index(repo)

      assert status.success?, output
      assert_includes output, "docs/chantiers/casse/memo.md: no | **Statut** | row in the header, shown as —"
      assert_includes read(repo, "docs/chantiers/README.md"), "| [`casse`](casse/memo.md) | — | — | 2026-11-05 | Cassé |"
    end
  end

  test "a number that origin/Develop gave since the branch left it is never given again, and --check refuses it" do
    in_repository do |repo|
      decision(repo, "adr/0002-sur-develop.md", "ADR-0002")
      git(repo, "add", "-A")
      git(repo, "commit", "-q", "-m", "develop")
      git(repo, "update-ref", "refs/remotes/origin/Develop", "HEAD")
      git(repo, "reset", "-q", "--hard", "HEAD~1")
      decision(repo, "adr/XXXX-mon-choix.md", "ADR-XXXX")

      output, status = build_index(repo, "--number")

      assert status.success?, output
      assert_includes output, "origin/Develop not fetched", "pas de dépôt distant : on le dit"
      assert_equal %w[0001-premier.md 0003-mon-choix.md], decisions(repo, "adr")

      FileUtils.mv(File.join(repo, "docs/decisions/adr/0003-mon-choix.md"), File.join(repo, "docs/decisions/adr/0002-mon-choix.md"))
      build_index(repo)
      output, status = build_index(repo, "--check")

      assert_not status.success?
      assert_includes output, "ADR-0002 taken on origin/Develop by 0002-sur-develop.md: rename docs/decisions/adr/0002-mon-choix.md " \
                              "to XXXX-mon-choix.md"
    end
  end

  private

  def memo(repo, slug, title, statut, type, opened, type_row: "Type de cycle")
    rows = [ ("| **#{type_row}** | #{type} |" if type), "| **Statut** | #{statut} |", "| **Ouvert le** | #{opened} |" ].compact
    write(repo, "docs/chantiers/#{slug}/memo.md", "#{title}\n\n| | |\n|---|---|\n#{rows.join("\n")}\n")
  end

  def git(repo, *args)
    env = ENV.keys.grep(/\AGIT_/).to_h { [ it, nil ] }
    Open3.capture2e(env, "git", "-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", *args)
  end

  def build_index(repo, *args)
    env = args.last.is_a?(Hash) ? args.pop : {}
    # Under the pre-commit hook, GIT_DIR and GIT_INDEX_FILE point at this repository: the throwaway one must not see them.
    env = ENV.keys.grep(/\AGIT_/).to_h { [ it, nil ] }.merge("GITHUB_BASE_REF" => nil, "GITHUB_REF_NAME" => nil).merge(env)
    Open3.capture2e(env, File.join(repo, "script/docs/build_index"), *args, chdir: repo)
  end

  def read(repo, path) = File.read(File.join(repo, path))

  def write(repo, path, text)
    FileUtils.mkdir_p(File.dirname(File.join(repo, path)))
    File.write(File.join(repo, path), text)
  end

  def decisions(repo, kind) = Dir.children(File.join(repo, "docs/decisions", kind)).grep(/\A\w{4}-/).sort

  def decision(repo, path, title, adr: nil)
    slug = File.basename(path, ".md").sub(/\A\w{4}-/, "")
    write(repo, "docs/decisions/#{path}", <<~MD)
      # #{title} : #{slug}
      <!-- index
      titre: #{slug}
      statut: Accepté
      #{"adr-lie: #{adr}\n" if path.start_with?("udr")}problematique: p
      -->

      | **Date** | 2026-10-20 |
    MD
  end

  # A chantier branch whose ADR index holds 0001-premier.md, and whose UDR and chantiers indexes are empty.
  def in_repository
    Dir.mktmpdir do |repo|
      FileUtils.mkdir_p(File.join(repo, "script/docs"))
      FileUtils.cp(SCRIPT, File.join(repo, "script/docs/build_index"))
      %w[adr udr].each { write(repo, "docs/decisions/#{it}/README.md", "<!-- index:start -->\n<!-- index:end -->\n") }
      write(repo, "docs/chantiers/README.md", "<!-- chantiers:start -->\n<!-- chantiers:end -->\n")
      decision(repo, "adr/0001-premier.md", "ADR-0001")
      assert build_index(repo).last.success?
      git(repo, "init", "-q", "-b", "refactor/x")
      git(repo, "add", "-A")
      git(repo, "commit", "-q", "-m", "base")
      yield repo
    end
  end
end
