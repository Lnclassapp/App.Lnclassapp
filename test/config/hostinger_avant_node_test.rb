require "test_helper"
require Rails.root.join("script/hostinger/avant_node").to_s

# Ce que l'image de Rails prépare pour l'application TypeScript, Rails allumé ou arrêté.
class HostingerAvantNodeTest < ActiveSupport::TestCase
  setup do
    @dir = Dir.mktmpdir
    @from, @to = %w[image volume].map { |name| File.join(@dir, name).tap { |path| Dir.mkdir(path) } }
    write(@from, "blog/partage-1.png", "image")
    write(@from, ".manifest.json", "neuf")
    config = ActiveRecord::Encryption.config
    @env = { "NODE_REPLICAS" => "1", "NODE_SECRET_KEY_BASE" => Rails.application.secret_key_base,
             "NODE_PRIMARY_KEY" => Array(config.primary_key).first, "NODE_DETERMINISTIC_KEY" => config.deterministic_key,
             "NODE_KEY_DERIVATION_SALT" => config.key_derivation_salt }
    @migrated = 0
  end

  teardown { FileUtils.rm_rf(@dir) }

  test "les fichiers de Rails arrivent, ceux des versions précédentes restent" do
    write(@to, "ancien-abc.css", "ancien")
    write(@to, ".manifest.json", "vieux")

    assert_match(/2 fichier/, prepare.first)
    assert_equal %w[ancien image neuf], %w[ancien-abc.css blog/partage-1.png .manifest.json].map { |name| File.read(File.join(@to, name)) }
    assert_match(/ 0 fichier/, prepare.first, "une seconde fois, rien à copier")
    assert_empty Dir.glob("**/*.partiel", File::FNM_DOTMATCH, base: @to)
  end

  test "sans fichier dans l'image, l'échec se voit" do
    FileUtils.rm_rf(Dir.children(@from).map { |name| File.join(@from, name) })

    assert_match(/public\/assets vide/, refusal)
  end

  test "chaque clé différente ou absente est refusée par son nom, jamais par sa valeur" do
    %w[NODE_SECRET_KEY_BASE NODE_PRIMARY_KEY NODE_DETERMINISTIC_KEY NODE_KEY_DERIVATION_SALT].each do |name|
      [ "autre-valeur", "", nil ].each do |value|
        message = refusal(name => value)

        assert_match(/: #{name}$/, message)
        assert_no_match(/autre-valeur/, message)
      end
    end
    assert_empty Dir.children(@to)
    assert_equal 0, @migrated
  end

  test "la base est migrée ici seulement quand Rails est arrêté" do
    prepare
    assert_equal 0, @migrated
    prepare("RAILS_REPLICAS" => "0")
    assert_equal 1, @migrated
  end

  test "Node à l'arrêt ou en maintenance : rien n'est lu ni écrit, même avec une mauvaise clé" do
    prepare("NODE_REPLICAS" => "0", "RAILS_REPLICAS" => "0", "NODE_PRIMARY_KEY" => "autre")

    assert_empty Dir.children(@to)
    assert_equal 0, @migrated
  end

  private

  def write(root, name, content)
    path = File.join(root, name)
    FileUtils.mkdir_p(File.dirname(path))
    File.write(path, content)
  end

  def prepare(changes = {})
    capture_io { AvantNode.run(env: @env.merge(changes), from: @from, to: @to, migrate: -> { @migrated += 1 }) }
  end

  def refusal(changes = {})
    capture_io { assert_raises(SystemExit) { AvantNode.run(env: @env.merge(changes), from: @from, to: @to, migrate: -> { @migrated += 1 }) } }.last
  end
end
