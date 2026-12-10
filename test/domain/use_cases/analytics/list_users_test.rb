require "test_helper"

module UseCases
  module Analytics
    # PRD « Onglet Utilisateurs » : seule l'équipe lit ; un filtre inconnu est ignoré ; la classe ne vaut que pour un établissement connu.
    class ListUsersTest < ActiveSupport::TestCase
      TODAY = Date.new(2026, 12, 10)
      Actor = Struct.new(:team) do
        def team? = team
      end

      class FakeUsers
        include Ports::Analytics::UserUsageReadPort

        attr_reader :page_calls

        def initialize(total: 120)
          @total = total
          @page_calls = []
        end

        def page(role:, filters:, page:, today:, per: 50)
          @page_calls << { role:, filters:, page:, per:, today: }
          { rows: [], total: @total }
        end

        def schools(role:) = [ { public_id: "SCH1", name: "Lycée A" } ]

        def classrooms(school_public_id:) = school_public_id == "SCH1" ? [ { public_id: "CLS1", name: "3ème A" } ] : []

        def measured_since = Date.new(2026, 12, 8)
      end

      def call(users: FakeUsers.new, actor: Actor.new(true), role: :students, filters: {}, page: 1)
        base = { school: nil, classroom: nil, segment: nil, app: nil }
        ListUsers.new(users:, policy: Policies::Analytics::ReadCockpitPolicy.new)
                 .call(actor:, role:, filters: base.merge(filters), page:, today: TODAY)
      end

      test "a non-team actor is refused and nothing is read" do
        users = FakeUsers.new
        result = call(users:, actor: Actor.new(false))

        assert_predicate result, :failure?
        assert_equal :forbidden, result.code
        assert_empty users.page_calls
      end

      test "the page carries the totals, the pages, the schools and the measure start" do
        value = call(page: 2).value

        assert_equal 120, value.total
        assert_equal 3, value.pages
        assert_equal 2, value.page
        assert_equal [ { public_id: "SCH1", name: "Lycée A" } ], value.schools
        assert_equal Date.new(2026, 12, 8), value.measured_since
      end

      test "an unknown school or class is ignored, a class needs a known school and the students role" do
        assert_nil call(filters: { school: "NOPE" }).value.filters[:school]
        assert_nil call(filters: { school: "SCH1", classroom: "NOPE" }).value.filters[:classroom]
        assert_nil call(filters: { classroom: "CLS1" }).value.filters[:classroom]
        assert_nil call(role: :teachers, filters: { school: "SCH1", classroom: "CLS1" }).value.filters[:classroom]
        assert_equal "CLS1", call(filters: { school: "SCH1", classroom: "CLS1" }).value.filters[:classroom]
        assert_equal [ { public_id: "CLS1", name: "3ème A" } ], call(filters: { school: "SCH1" }).value.classrooms
      end

      test "a page past the end falls back on the last page" do
        users = FakeUsers.new
        value = call(users:, page: 9).value

        assert_equal 3, value.page
        assert_equal 3, users.page_calls.last[:page]
      end

      test "no one gives one empty page" do
        value = call(users: FakeUsers.new(total: 0)).value

        assert_equal 1, value.pages
        assert_equal 1, value.page
      end
    end
  end
end
