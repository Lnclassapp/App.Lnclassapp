# 🔌 INFRA · Health::ErrorCounter
# Rôle : abonné à Rails.error ; compte chaque signalement sous la clé « classe@source », jamais son message, son contexte ni sa trace
# ADR  : 0155 (§4.2, §6)
module Health
  class ErrorCounter
    def initialize(collector: Collector.instance)
      @collector = collector
    end

    # La signature est celle de Rails.error ; `severity` et `context` ne sont pas lus : ils peuvent porter des données de l'élève.
    def report(error, handled:, severity: nil, context: nil, source: nil)
      @collector.record_error(key: "#{error.class.name || 'anonymous'}@#{source}", unhandled: !handled)
    end
  end
end
