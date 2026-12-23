# A counter shared by every factory, so that each default value is unique within a test.
# Parallel workers are forked processes: each one counts on its own, in its own database.
module Factories
  module Sequence
    ActiveSupport::TestCase.include(self)

    @count = 0

    def self.next = @count += 1

    def factory_sequence = Sequence.next

    # The eight digits of a generated phone number. They start at 60,000,000: a test that writes a number by hand
    # (« 0700000077 ») would otherwise meet the 77th generated one, depending on the tests played before it.
    def factory_phone_digits = format("%08d", 60_000_000 + factory_sequence)
  end
end
