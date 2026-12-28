# Mini application Rails, mêmes réglages que le dépôt (load_defaults 8.1), avec des clés FACTICES.
# Elle charge les vrais fichiers du dépôt : si l'un d'eux change, les vecteurs changent aussi.
ENV["RAILS_ENV"] = "production"
ENV["DATABASE_URL"] = "postgresql://127.0.0.1/aucune" # exigée au démarrage, jamais ouverte
require "tmpdir"
require "rails"
%w[active_model/railtie active_record/railtie action_controller/railtie action_view/railtie].each { require it }

module CompatApp
  FAKE_SECRET_KEY_BASE = "cle-factice-de-test-".ljust(128, "0123456789abcdef").freeze
  FAKE_ENCRYPTION = { primary_key: "cle-primaire-factice", deterministic_key: "cle-deterministe-factice", key_derivation_salt: "sel-factice" }.freeze
  REPO = File.expand_path("../../../../..", __dir__)

  class Application < Rails::Application
    config.root = Dir.mktmpdir("rails-compat")
    config.load_defaults 8.1
    config.eager_load = false
    config.logger = Logger.new(File::NULL)
    config.hosts.clear
    config.secret_key_base = FAKE_SECRET_KEY_BASE
    # Rails nomme le cookie d'après l'application : le nom réel est fixé ici.
    config.session_store :cookie_store, key: "_app_lnclassapp_session"
    FAKE_ENCRYPTION.each { |name, value| config.active_record.encryption.public_send(:"#{name}=", value) }
  end

  def self.load_repo(*paths) = paths.each { load File.join(REPO, it) }
end

module Ports; module Assessment; module OfflinePackSignerPort; end; end; end
require "tmpdir"
CompatApp::Application.initialize!
CompatApp.load_repo("app/domain/entities/identity/secret_digest.rb", "app/domain/entities/assessment/answer_shuffle.rb",
                    "app/infrastructure/repositories/assessment/offline_pack_signer.rb", "app/helpers/offline_helper.rb",
                    "app/infrastructure/queries/assessment/offline_pack_query.rb")
