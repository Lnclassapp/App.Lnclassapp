# ADR-0140 (amendment of 2026-11-17): the Active Storage service of the environment, read from ACTIVE_STORAGE_SERVICE.
# On the VPS, files are on a Docker volume ("local"): Staging, Develop and, since 2026-12-30, the production. Without the
# variable, the bucket ("railway").
# Plain Ruby, nothing else required: loaded by config/environments/production.rb.
module StorageService
  ALLOWED = %w[railway local].freeze

  # "local" without a volume would lose every new file at the next deploy (F-25). The production therefore takes it only
  # with ACTIVE_STORAGE_VOLUME=1, which deploy/hostinger/compose.yaml sets beside the volume; else the boot stops.
  def self.for(env = ENV)
    name = env["ACTIVE_STORAGE_SERVICE"].to_s.strip
    name = "railway" if name.empty?
    raise ArgumentError, "ACTIVE_STORAGE_SERVICE=#{name}: only #{ALLOWED.join(' or ')}" unless ALLOWED.include?(name)
    if name == "local" && env["RAILWAY_ENVIRONMENT_NAME"].to_s.strip.casecmp?("production") && env["ACTIVE_STORAGE_VOLUME"] != "1"
      raise ArgumentError, "ACTIVE_STORAGE_SERVICE=local refused in production without its volume (ACTIVE_STORAGE_VOLUME=1, F-25)"
    end

    name.to_sym
  end
end
