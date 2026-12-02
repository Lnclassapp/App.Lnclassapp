# In-memory KnownDeviceRepositoryPort: what was remembered, forgotten, revoked or purged.
class FakeKnownDevices
  include Ports::Identity::KnownDeviceRepositoryPort

  attr_reader :remembered, :forgotten, :revoked, :purged

  def initialize(remaining: 0) = (@remembered, @forgotten, @revoked, @purged, @remaining = [], [], [], [], remaining)
  def remember(token_digest:, user_id:, at:, previous_digest: nil) = (@remembered << [ token_digest, user_id, at, previous_digest ]; true)
  def forget(token_digest:, public_id:) = (@forgotten << [ token_digest, public_id ]; @remaining)
  def revoke_all_for(user_id:) = (@revoked << user_id; 1)
  def purge_expired(at:) = (@purged << at; 2)
end
