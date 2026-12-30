require "active_storage/service/s3_service"

module ActiveStorage
  # The old bucket (ADR-0140, amendment of 2026-12-30). Files written on it before that date keep it in service_name, but it
  # may be unreachable: such a file is then absent, like a deleted one, instead of a 500. Always logged, never silent.
  # Uploading is untouched: a failed upload must still fail.
  class Service::RetiredS3Service < Service::S3Service
    UNREACHABLE = [ Aws::Errors::ServiceError, Aws::Errors::MissingCredentialsError, Seahorse::Client::NetworkingError ].freeze

    def download(key, &block)
      super
    rescue *UNREACHABLE => error
      log_unreachable("download", key, error)
      raise ActiveStorage::FileNotFoundError
    end

    def download_chunk(key, range)
      super
    rescue *UNREACHABLE => error
      log_unreachable("download", key, error)
      raise ActiveStorage::FileNotFoundError
    end

    # Raising would break the person's action, or roll back the erasure of an account. The file then stays on the bucket:
    # the log line is the trace, and the whole bucket must be emptied before any reuse (ADR-0140).
    def delete(key)
      super
    rescue *UNREACHABLE => error
      log_unreachable("delete", key, error)
    end

    # Active Storage also deletes the variants of every image this way.
    def delete_prefixed(prefix)
      super
    rescue *UNREACHABLE => error
      log_unreachable("delete_prefixed", prefix, error)
    end

    private

    def log_unreachable(action, key, error)
      Rails.logger.error("[RetiredS3Service] bucket unreachable action=#{action} key=#{key} error=#{error.class}")
      nil
    end
  end
end
