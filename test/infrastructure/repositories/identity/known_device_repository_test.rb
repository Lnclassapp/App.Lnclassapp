require "test_helper"

module Repositories
  module Identity
    class KnownDeviceRepositoryTest < ActiveSupport::TestCase
      setup do
        @repository = KnownDeviceRepository.new
        @now = Time.current.change(usec: 0)
        @digest = "a" * 64
      end

      def remember(user, at: @now, digest: @digest) = @repository.remember(token_digest: digest, user_id: user.id, at:)

      def find(at: @now, digest: @digest) = @repository.find_by_token_digest(token_digest: digest, at:)

      test "remembering with a previous digest renews the same device, keeps its accounts and kills the old digest" do
        first = create_student
        second = create_student
        remember(first)
        device_id = Orm::Identity::KnownDevice.sole.id

        @repository.remember(token_digest: "b" * 64, previous_digest: @digest, user_id: second.id, at: @now)

        assert_equal [ device_id ], Orm::Identity::KnownDevice.ids
        assert_nil find
        assert_equal 2, find(digest: "b" * 64).accounts.size
      end

      test "an unknown previous digest creates the device under the new digest" do
        @repository.remember(token_digest: "c" * 64, previous_digest: "d" * 64, user_id: create_student.id, at: @now)

        assert_equal 1, find(digest: "c" * 64).accounts.size
      end

      test "an unknown digest gives no number and forgets nothing" do
        remember create_student

        assert_nil @repository.contact_for(token_digest: "e" * 64, public_id: "AcCoUnT0000001", at: @now)
        assert_equal 0, @repository.forget(token_digest: "e" * 64, public_id: "AcCoUnT0000001")
        assert_equal 1, Orm::Identity::KnownDeviceAccount.count
      end

      test "an unknown digest finds nothing" do
        assert_nil find
      end

      test "a remembered account shows its first name and masked number, never the full number" do
        student = create_student(first_name: "Awa", contact: "0584285885")
        remember(student)

        account = find.primary

        assert_equal [ "Awa", "05 84 2• •• 85", student.id ], [ account.first_name, account.masked_contact, account.user_id ]
        assert_equal 14, account.public_id.length
        assert_not_includes account.inspect, "0584285885"
      end

      test "the device keeps only the digest, and remembering again keeps one row per account" do
        student = create_student
        remember(student)
        remember(student, at: @now + 1.minute)

        assert_equal 1, Orm::Identity::KnownDevice.count
        assert_equal @digest, Orm::Identity::KnownDevice.first.token_digest
        assert_equal 1, Orm::Identity::KnownDeviceAccount.count
        assert_equal @now + 1.minute, Orm::Identity::KnownDeviceAccount.first.last_used_at
      end

      test "accounts come most recent first" do
        old, recent = create_student, create_student
        remember(old, at: @now - 2.days)
        remember(recent, at: @now - 1.day)

        assert_equal [ recent.id, old.id ], find.accounts.map(&:user_id)
      end

      test "a fourth account evicts the least recently used one" do
        users = Array.new(4) { create_student }
        users.each_with_index { |user, index| remember(user, at: @now - (10 - index).hours) }

        assert_equal users.last(3).map(&:id).reverse, find.accounts.map(&:user_id)
        assert_equal 3, Orm::Identity::KnownDeviceAccount.count
      end

      test "using an account again saves it from the next eviction" do
        users = Array.new(3) { create_student }
        users.each_with_index { |user, index| remember(user, at: @now - (10 - index).hours) }
        remember(users.first, at: @now - 1.hour)
        remember(create_student, at: @now)

        assert_not_includes find.accounts.map(&:user_id), users.second.id
        assert_includes find.accounts.map(&:user_id), users.first.id
      end

      test "an entry unused for 90 days is ignored, one day short it is not" do
        stale, fresh = create_student, create_student
        remember(stale, at: @now - 91.days)
        remember(fresh, at: @now - 89.days)

        assert_equal [ fresh.id ], find.accounts.map(&:user_id)
      end

      test "a device with only stale entries finds nothing" do
        remember(create_student, at: @now - 91.days)

        assert_nil find
      end

      test "an anonymized account is ignored" do
        student = create_student
        remember(student)
        student.update_columns(anonymized_at: @now, contact: nil)

        assert_nil find
      end

      test "two devices keep their own accounts" do
        mine, yours = create_student, create_student
        remember(mine)
        remember(yours, digest: "b" * 64)

        assert_equal [ mine.id ], find.accounts.map(&:user_id)
        assert_equal [ yours.id ], find(digest: "b" * 64).accounts.map(&:user_id)
      end

      test "contact_for gives the number of an account of this device only" do
        student = create_student(contact: "0584285885")
        other = create_student
        remember(student)
        remember(other, digest: "b" * 64)
        public_id = find.primary.public_id

        assert_equal "0584285885", @repository.contact_for(token_digest: @digest, public_id:, at: @now)
        assert_nil @repository.contact_for(token_digest: "b" * 64, public_id:, at: @now)
        assert_nil @repository.contact_for(token_digest: @digest, public_id:, at: @now + 91.days)
      end

      test "forget removes one account and tells how many remain" do
        first, second = create_student, create_student
        remember(first, at: @now - 1.hour)
        remember(second)

        remaining = @repository.forget(token_digest: @digest, public_id: find.primary.public_id)

        assert_equal 1, remaining
        assert_equal [ first.id ], find.accounts.map(&:user_id)
      end

      test "forgetting the last account removes the device" do
        remember(create_student)

        assert_equal 0, @repository.forget(token_digest: @digest, public_id: find.primary.public_id)
        assert_equal 0, Orm::Identity::KnownDevice.count
      end

      test "forgetting an account of another device removes nothing" do
        remember(create_student)
        remember(create_student, digest: "b" * 64)
        foreign = find(digest: "b" * 64).primary.public_id

        assert_equal 1, @repository.forget(token_digest: @digest, public_id: foreign)
        assert_equal 2, Orm::Identity::KnownDeviceAccount.count
      end

      test "revoke_all_for removes every entry of the account on every device" do
        student, other = create_student, create_student
        remember(student)
        remember(student, digest: "b" * 64)
        remember(other)

        assert_equal 2, @repository.revoke_all_for(user_id: student.id)
        assert_equal [ other.id ], find.accounts.map(&:user_id)
        assert_nil find(digest: "b" * 64)
      end

      test "purge_expired removes old entries and the devices left empty" do
        remember(create_student, at: @now - 91.days)
        remember(create_student, digest: "b" * 64, at: @now)

        assert_equal 1, @repository.purge_expired(at: @now)
        assert_equal 1, Orm::Identity::KnownDevice.count
      end

      test "deleting the user removes its entries by the foreign key" do
        student = create_student
        remember(student)

        Orm::User.where(id: student.id).delete_all

        assert_equal 0, Orm::Identity::KnownDeviceAccount.count
      end
    end
  end
end
