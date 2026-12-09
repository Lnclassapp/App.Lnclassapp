# 🔌 INFRA · Repositories::School::SchoolHolidayRepository
# Rôle : traduit Orm::SchoolHoliday ↔ Entities::School::SchoolHoliday ; adaptateur unique du port des vacances scolaires
# ADR  : XXXX (événements d'usage v2) §4.3.5
module Repositories
  module School
    class SchoolHolidayRepository
      include Ports::School::SchoolHolidayRepository

      def all
        Orm::SchoolHoliday.order(starts_on: :desc, id: :desc).map { |record| map_to_entity(record) }
      end

      def between(from:, to:)
        Orm::SchoolHoliday.where(starts_on: ..to, ends_on: from..).order(:starts_on, :id).map { |record| map_to_entity(record) }
      end

      def add(holiday:)
        record = Orm::SchoolHoliday.create!(starts_on: holiday.starts_on, ends_on: holiday.ends_on, label: holiday.label)
        ::Shared::Result.success(map_to_entity(record))
      end

      def remove(public_id:)
        record = Orm::SchoolHoliday.find_by(public_id:)
        return ::Shared::Result.failure(:not_found) if record.nil?

        record.destroy!
        ::Shared::Result.success(map_to_entity(record))
      end

      private

      def map_to_entity(record)
        Entities::School::SchoolHoliday.new(id: record.id, public_id: record.public_id, starts_on: record.starts_on, ends_on: record.ends_on, label: record.label)
      end
    end
  end
end
