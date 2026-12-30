# Rails de référence du comparateur : instant figé, une base par requête, arrêt tout seul quand personne ne s'en sert.
Rails.application.configure do
  config.active_record.encryption.primary_key = ENV.fetch("ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY")
  config.active_record.encryption.deterministic_key = ENV.fetch("ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY")
  config.active_record.encryption.key_derivation_salt = ENV.fetch("ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT")
  config.x.health.enabled = false
end

# L'horloge : figée sur LNCLASS_FROZEN_NOW ; `ReferenceClock.at` la déplace, pour que la graine rejoue des actions passées.
module ReferenceClock
  mattr_accessor :instant, default: Time.iso8601(ENV.fetch("LNCLASS_FROZEN_NOW"))

  def self.at(time)
    before = instant
    self.instant = time.to_time.utc
    yield
  ensure
    self.instant = before
  end

  Time.singleton_class.prepend(Module.new { def now(in: nil) = (zone = binding.local_variable_get(:in)) ? ReferenceClock.instant.getlocal(zone) : ReferenceClock.instant.getlocal })
  Date.singleton_class.prepend(Module.new { def today(*) = ReferenceClock.instant.to_date })
  DateTime.singleton_class.prepend(Module.new { def now(*) = ReferenceClock.instant.to_datetime })
end

# Les fichiers aussi : ceux de l'exécution qui appelle (lib/files.ts), sinon ceux de la graine.
module ReferenceFiles
  def root = ActiveSupport::IsolatedExecutionState[:reference_files] || super
end
ActiveSupport.on_load(:active_storage_blob) do
  require "active_storage/service/disk_service"
  ActiveStorage::Service::DiskService.prepend(ReferenceFiles)
end

# X-Reference-Database : la base de l'exécution qui appelle. Un seul Rails sert ainsi tous les agents, chacun sur ses copies.
class ReferenceDatabase
  NAME = /\Alnclass_cmp_[a-z0-9_]{1,40}\z/
  IDLE_SECONDS = 1200

  def initialize(app)
    @app = app
    @known = Concurrent::Set.new
    @last = monotonic
    watch if ENV["LNCLASS_REFERENCE_SERVER"]
  end

  def call(env)
    @last = monotonic
    return forget(env["QUERY_STRING"]) if env["PATH_INFO"] == "/__reference/forget"

    name = env["HTTP_X_REFERENCE_DATABASE"].to_s
    return [ 400, { "content-type" => "text/plain" }, [ "X-Reference-Database manque" ] ] unless NAME.match?(name)

    connect(name)
    ActiveSupport::IsolatedExecutionState[:reference_files] = files_of(name)
    ActiveRecord::Base.connected_to(role: :writing, shard: name.to_sym) { @app.call(env) }
  ensure
    ActiveSupport::IsolatedExecutionState.delete(:reference_files)
  end

  private

  def monotonic = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  def handler = ActiveRecord::Base.connection_handler

  def files_of(name)
    folder = File.join(ENV.fetch("REF"), "#{name}.files", "storage")
    folder if File.directory?(folder)
  end

  def connect(name)
    return unless @known.add?(name)

    base = ActiveRecord::Base.connection_db_config
    config = ActiveRecord::DatabaseConfigurations::HashConfig.new("production", name, base.configuration_hash.merge(database: name))
    handler.establish_connection(config, owner_name: ActiveRecord::Base, role: :writing, shard: name.to_sym)
  end

  def forget(name)
    handler.remove_connection_pool("ActiveRecord::Base", role: :writing, shard: name.to_sym) if @known.delete?(name)
    [ 200, { "content-type" => "text/plain" }, [ "ok" ] ]
  end

  def watch
    Thread.new do
      sleep 30 while monotonic - @last < IDLE_SECONDS
      Process.kill("TERM", Process.pid)
    end
  end
end
Rails.application.config.middleware.insert_before 0, ReferenceDatabase if ENV["LNCLASS_REFERENCE_SERVER"]
