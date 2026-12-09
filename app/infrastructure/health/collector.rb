# 🔌 INFRA · Health::Collector
# Rôle : cumule en mémoire, sous Mutex, les requêtes (par route), jobs (par classe) et erreurs (par classe) de l'heure ; une écriture groupée par minute
# ADR  : 0155 (§4.2, §4.3, §6)
module Health
  # Rien ici ne touche la base pendant une requête : `record_*` incrémente un Hash. Le fil `Concurrent::TimerTask` n'est démarré qu'à la
  # première mesure du processus (donc après le fork de Puma) et ne tourne que si un intervalle est donné ; il écrit par `flush`, qui
  # n'écrit rien de plus que la clé, les comptes et les durées : jamais une URL, un paramètre ni le message d'une erreur.
  class Collector
    Row = Data.define(:hour, :kind, :key, :count, :failures, :duration_ms_sum, :duration_ms_max, :histogram)

    # Ni le point de santé, ni Mission Control, ni Active Storage ne sont des écrans de l'élève.
    IGNORED = %w[rails/health#show].freeze
    IGNORED_PREFIXES = %w[mission_control/ active_storage/].freeze
    MAX_KEY = 120

    # Un seul cumul par processus, créé à la première mesure ; ce qu'il lit de la configuration, il le lit à chaque mesure.
    @instance_lock = Mutex.new

    def self.instance = @instance || @instance_lock.synchronize { @instance ||= build }

    def self.build
      health = Rails.configuration.x.health
      new(interval: health.flush_every, enabled: -> { Rails.configuration.x.health.enabled })
    end

    # Le cumul d'une heure, d'un type et d'une clé.
    Bucket = Struct.new(:count, :failures, :duration_ms_sum, :duration_ms_max, :histogram)
    private_constant :Bucket

    def initialize(store: SampleStore.new, clock: -> { Time.now.utc }, interval: nil, enabled: -> { true }, exit_hook: ->(&block) { Kernel.at_exit(&block) })
      @store = store
      @clock = clock
      @interval = interval
      @enabled = enabled
      @exit_hook = exit_hook
      @mutex = Mutex.new
      @buckets = {}
    end

    def record_request(key:, ms:, failed:)
      return if IGNORED.include?(key) || IGNORED_PREFIXES.any? { key.to_s.start_with?(it) }

      record("request", key, ms:, failures: failed ? 1 : 0)
    end

    def record_job(key:, ms:, failed:) = record("job", key, ms:, failures: failed ? 1 : 0)

    def record_error(key:, unhandled:) = record("error", key, ms: nil, failures: unhandled ? 1 : 0)

    # Rend le cumul et le remet à zéro.
    def drain
      buckets = @mutex.synchronize { @buckets.tap { @buckets = {} } }
      buckets.map do |(hour, kind, key), bucket|
        Row.new(hour:, kind:, key:, count: bucket.count, failures: bucket.failures, duration_ms_sum: bucket.duration_ms_sum,
                duration_ms_max: bucket.duration_ms_max, histogram: bucket.histogram)
      end
    end

    # Écrit le cumul et rend le nombre de lignes écrites. Un échec ne casse rien : signalé (handled), le cumul de cette minute est perdu.
    def flush
      rows = drain
      return 0 if rows.empty?

      @store.upsert(rows)
    rescue StandardError => error
      Rails.error.report(error, handled: true, severity: :error, source: "health.flush")
      0
    end

    def stop = @flusher&.shutdown

    private

    # Garde de réentrance, propre au fil : un signalement fait pendant une mesure passe par ErrorCounter, qui rappellerait `record`
    # (boucle, puis SystemStackError, qui n'est pas une StandardError). Pendant une mesure, une autre est simplement perdue.
    def record(kind, key, ms:, failures:)
      return if Thread.current[:health_recording]

      Thread.current[:health_recording] = true
      begin
        add(kind, key, ms:, failures:)
      rescue StandardError => error
        # Une mesure ne casse jamais la requête de l'élève : signalée (hors du Mutex, déjà relâché), perdue.
        Rails.error.report(error, handled: true, severity: :error, source: "health.record")
      ensure
        Thread.current[:health_recording] = nil
      end
    end

    def add(kind, key, ms:, failures:)
      return unless @enabled.call

      key = key.to_s.strip.first(MAX_KEY)
      return if key.empty? || key.match?(/[?=]/)

      hour = @clock.call.beginning_of_hour
      @mutex.synchronize do
        start_flusher if @interval && @flusher_pid != Process.pid
        bucket = (@buckets[[ hour, kind, key ]] ||= Bucket.new(0, 0, 0, 0, Entities::Health::LatencyHistogram.new))
        bucket.count += 1
        bucket.failures += failures
        next unless ms

        bucket.duration_ms_sum += ms
        bucket.duration_ms_max = ms if ms > bucket.duration_ms_max
        bucket.histogram.add(ms)
      end
    end

    # Appelé sous le Mutex, à la première mesure du processus : un worker Puma forké repart de zéro (ses fils n'existent plus).
    def start_flusher
      @flusher_pid = Process.pid
      @flusher = Concurrent::TimerTask.new(execution_interval: @interval) { Rails.application.executor.wrap { flush } }
      @flusher.execute
      @exit_hook.call do
        stop
        flush
      end
    end
  end
end
