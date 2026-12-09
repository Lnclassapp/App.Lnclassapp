require "test_helper"

module Repositories
  module School
    class SchoolHolidayRepositoryTest < ActiveSupport::TestCase
      setup { @repository = SchoolHolidayRepository.new }

      def add(starts_on, ends_on, label)
        @repository.add(holiday: Entities::School::SchoolHoliday.new(starts_on: Date.parse(starts_on), ends_on: Date.parse(ends_on), label:))
      end

      test "add returns the entity with its id; all lists the most recent first" do
        old = add("2026-10-19", "2026-11-01", "Toussaint").value
        recent = add("2026-12-21", "2027-01-03", "Noël 2026").value

        assert_not_nil old.id
        assert_equal [ recent.label, old.label ], @repository.all.map(&:label)
        assert_equal Date.new(2027, 1, 3), @repository.all.first.ends_on
      end

      test "between keeps the periods that touch the interval, bounds included" do
        add("2026-10-19", "2026-11-01", "Toussaint")
        add("2026-12-21", "2027-01-03", "Noël 2026")

        assert_equal [ "Noël 2026" ], @repository.between(from: Date.new(2027, 1, 3), to: Date.new(2027, 1, 10)).map(&:label)
        assert_equal [ "Toussaint" ], @repository.between(from: Date.new(2026, 10, 1), to: Date.new(2026, 10, 19)).map(&:label)
        assert_empty @repository.between(from: Date.new(2026, 11, 2), to: Date.new(2026, 12, 20))
      end

      test "remove returns the period removed, not_found when unknown" do
        holiday = add("2026-12-21", "2027-01-03", "Noël 2026").value

        assert_equal "Noël 2026", @repository.remove(public_id: holiday.public_id).value.label
        assert_empty @repository.all
        assert_equal :not_found, @repository.remove(public_id: holiday.public_id).code
      end

      test "the base refuses an end before the start" do
        assert_raises(ActiveRecord::StatementInvalid) do
          Orm::SchoolHoliday.create!(starts_on: Date.new(2026, 12, 21), ends_on: Date.new(2026, 12, 20), label: "x")
        end
      end
    end
  end
end
