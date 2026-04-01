/**
 * Refresh tokens data access layer.
 */
const crypto = require('crypto');

function refreshTokensData(db) {
  const TABLE = 'refresh_tokens';

  return {
    /**
     * Hash a raw refresh token before storage.
     */
    hashToken(rawToken) {
      return crypto.createHash('sha256').update(rawToken).digest('hex');
    },

    async create({ userId, tokenHash, expiresAt }) {
      const [token] = await db(TABLE)
        .insert({
          user_id: userId,
          token_hash: tokenHash,
          expires_at: expiresAt,
        })
        .returning('*');
      return token;
    },

    async findByTokenHash(tokenHash) {
      return db(TABLE)
        .where({ token_hash: tokenHash })
        .whereNull('revoked_at')
        .where('expires_at', '>', db.fn.now())
        .first();
    },

    async revoke(id) {
      return db(TABLE)
        .where({ id })
        .update({ revoked_at: db.fn.now() });
    },

    async revokeAllForUser(userId) {
      return db(TABLE)
        .where({ user_id: userId })
        .whereNull('revoked_at')
        .update({ revoked_at: db.fn.now() });
    },
  };
}

module.exports = refreshTokensData;
