# What the TypeScript application needs from the image of Rails before it starts, Rails running or not (service
# « avant-node » of deploy/hostinger/compose.yaml, at each deployment). Prints names only, never a value.
# A failure fails the deployment: neither a wrong key, nor a missing copy of the assets, goes unnoticed.
require "fileutils"

module AvantNode
  module_function

  ENCRYPTION = {
    "NODE_PRIMARY_KEY" => :primary_key,
    "NODE_DETERMINISTIC_KEY" => :deterministic_key,
    "NODE_KEY_DERIVATION_SALT" => :key_derivation_salt
  }.freeze

  def run(env: ENV, from: Rails.public_path.join("assets"), to: "/rails-assets", migrate: method(:prepare_database))
    # Node stopped, maintenance included: nothing to prepare, and nothing may write to the base.
    return puts("avant-node : Node à l'arrêt, rien à préparer") if env["NODE_REPLICAS"] == "0"

    wrong = different_keys(env)
    abort "avant-node : valeurs différentes de celles de Rails : #{wrong.join(', ')}" if wrong.any?
    copied = copy(from.to_s, to.to_s)
    # Rails migrates at its own start, when it has one.
    migrate.call if env["RAILS_REPLICAS"] == "0"
    puts "avant-node : clés identiques à celles de Rails, #{copied} fichier(s) de public/assets copié(s)"
  end

  # Another key would sign everyone out and make the encrypted columns unreadable.
  def different_keys(env)
    config = ActiveRecord::Encryption.config
    expected = { "NODE_SECRET_KEY_BASE" => Rails.application.secret_key_base }
               .merge(ENCRYPTION.transform_values { |name| config.public_send(name) })
    expected.reject { |name, value| Array(value) == [ env[name] ] }.keys
  end

  # The files of older revisions stay: pages still open and links already shared name them. Each file appears whole.
  def copy(from, to)
    files = Dir.glob("**/*", File::FNM_DOTMATCH, base: from).select { |name| File.file?(File.join(from, name)) }
    abort "avant-node : public/assets vide dans l'image de Rails, rien à copier" if files.empty?
    files.count do |name|
      source, target = File.join(from, name), File.join(to, name)
      next if File.exist?(target) && FileUtils.identical?(source, target)

      FileUtils.mkdir_p(File.dirname(target))
      FileUtils.cp(source, "#{target}.partiel")
      File.rename("#{target}.partiel", target)
    end
  end

  def prepare_database = system("./bin/rails", "db:prepare", "db:seed", exception: true)
end

AvantNode.run if File.expand_path($PROGRAM_NAME) == File.expand_path(__FILE__)
