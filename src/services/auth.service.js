const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const config = require('../config');
const {
  ConflictError,
  UnauthorizedError,
  NotFoundError,
} = require('../utils/AppError');

/**
 * Parse time string like '15m', '7d', '1h' to milliseconds.
 */
function parseExpiry(str) {
  const match = str.match(/^(\d+)(s|m|h|d)$/);
  if (!match) throw new Error(`Invalid expiry format: ${str}`);
  const value = parseInt(match[1], 10);
  const unit = match[2];
  const multipliers = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return value * multipliers[unit];
}

function authService({ usersData, refreshTokensData, tenantsData, rolesData }) {
  /**
   * Generate JWT access token.
   */
  function generateAccessToken(user) {
    return jwt.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        tenantId: user.tenant_id || null,
      },
      config.JWT_SECRET,
      { expiresIn: config.JWT_ACCESS_EXPIRES_IN }
    );
  }

  /**
   * Generate a random refresh token and store its hash.
   */
  async function generateRefreshToken(userId) {
    const rawToken = crypto.randomBytes(64).toString('hex');
    const tokenHash = refreshTokensData.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + parseExpiry(config.JWT_REFRESH_EXPIRES_IN));

    await refreshTokensData.create({
      userId,
      tokenHash,
      expiresAt,
    });

    return rawToken;
  }

  /**
   * Generate a tenant-safe slug from a name.
   */
  function slugify(name) {
    return name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }

  return {
    /**
     * Register a new tenant + tenant_admin user.
     */
    async register({ email, password, firstname, lastname, phone, companyName, tenantName }) {
      // Check if email already exists
      const existingUser = await usersData.findByEmail(email);
      if (existingUser) {
        throw new ConflictError('Email is already registered');
      }

      // Generate unique slug
      let slug = slugify(tenantName || companyName || firstname);
      let suffix = 0;
      while (await tenantsData.slugExists(slug + (suffix ? `-${suffix}` : ''))) {
        suffix++;
      }
      if (suffix) slug = `${slug}-${suffix}`;

      // Create tenant
      const tenant = await tenantsData.create({
        name: tenantName || companyName || `${firstname}'s Workspace`,
        slug,
        company_name: companyName || null,
      });

      // Hash password
      const password_hash = await bcrypt.hash(password, 12);

      // Create user as tenant_admin
      const user = await usersData.create({
        email,
        password_hash,
        firstname,
        lastname,
        phone,
        role: 'tenant_admin',
        tenant_id: tenant.id,
      });

      // Generate tokens
      const accessToken = generateAccessToken(user);
      const refreshToken = await generateRefreshToken(user.id);

      // Strip password_hash from response
      const { password_hash: _, ...safeUser } = user;

      return {
        user: safeUser,
        tenant,
        tokens: {
          access: accessToken,
          refresh: refreshToken,
        },
      };
    },

    /**
     * Login with email and password.
     */
    async login({ email, password }) {
      const user = await usersData.findByEmail(email);
      if (!user) {
        throw new UnauthorizedError('Invalid email or password');
      }

      if (user.status !== 'active') {
        throw new UnauthorizedError('Account is inactive');
      }

      const validPassword = await bcrypt.compare(password, user.password_hash);
      if (!validPassword) {
        throw new UnauthorizedError('Invalid email or password');
      }

      // Load tenant if user has one
      let tenant = null;
      if (user.tenant_id) {
        tenant = await tenantsData.findById(user.tenant_id);
        if (tenant && tenant.status !== 'active') {
          throw new UnauthorizedError('Tenant account is suspended');
        }
      }

      // Update last login
      await usersData.updateLastLogin(user.id);

      // Generate tokens
      const accessToken = generateAccessToken(user);
      const refreshToken = await generateRefreshToken(user.id);

      const { password_hash: _, ...safeUser } = user;

      return {
        user: safeUser,
        tenant,
        tokens: {
          access: accessToken,
          refresh: refreshToken,
        },
      };
    },

    /**
     * Refresh the access token using a valid refresh token.
     * Rotates the refresh token (revokes old, issues new).
     */
    async refreshToken({ refreshToken: rawToken }) {
      const tokenHash = refreshTokensData.hashToken(rawToken);
      const storedToken = await refreshTokensData.findByTokenHash(tokenHash);

      if (!storedToken) {
        throw new UnauthorizedError('Invalid or expired refresh token');
      }

      // Revoke the old token (rotation)
      await refreshTokensData.revoke(storedToken.id);

      // Load the user
      const user = await usersData.findById(storedToken.user_id);
      if (!user || user.status !== 'active') {
        throw new UnauthorizedError('User account is inactive');
      }

      // Issue new tokens
      const accessToken = generateAccessToken(user);
      const newRefreshToken = await generateRefreshToken(user.id);

      return {
        tokens: {
          access: accessToken,
          refresh: newRefreshToken,
        },
      };
    },

    /**
     * Logout — revoke all refresh tokens for the user.
     */
    async logout(userId) {
      await refreshTokensData.revokeAllForUser(userId);
      return { message: 'Logged out successfully' };
    },

    /**
     * Forgot password — generate a reset token.
     * For Phase 1, we just log it (no email sending).
     */
    async forgotPassword({ email }) {
      const user = await usersData.findByEmail(email);
      // Always return success to avoid leaking email existence
      if (!user) {
        return { message: 'If the email exists, a reset link has been sent' };
      }

      // Generate reset token
      const resetToken = crypto.randomBytes(32).toString('hex');
      const resetTokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
      const resetExpires = new Date(Date.now() + 3600000); // 1 hour

      await usersData.update(user.id, {
        reset_token_hash: resetTokenHash,
        reset_token_expires: resetExpires,
      });

      // In Phase 1, log the token. In production, send via email.
      // logger.info(`Password reset token for ${email}: ${resetToken}`);

      return {
        message: 'If the email exists, a reset link has been sent',
        // Only return in non-production for testing
        ...(config.NODE_ENV !== 'production' && { resetToken }),
      };
    },

    /**
     * Reset password using the reset token.
     */
    async resetPassword({ token, newPassword }) {
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

      // Find user with valid, non-expired reset token
      const user = await usersData.findByResetToken(tokenHash);

      if (!user) {
        throw new UnauthorizedError('Invalid or expired reset token');
      }

      const password_hash = await bcrypt.hash(newPassword, 12);

      await usersData.update(user.id, {
        password_hash,
        reset_token_hash: null,
        reset_token_expires: null,
      });

      // Revoke all refresh tokens (force re-login everywhere)
      await refreshTokensData.revokeAllForUser(user.id);

      return { message: 'Password reset successfully' };
    },

    /**
     * Get current user's profile with tenant and permissions.
     */
    async getMe(userId) {
      const user = await usersData.findByIdWithTenant(userId);
      if (!user) {
        throw new NotFoundError('User not found');
      }

      const permissions = await usersData.getPermissions(userId);

      const { password_hash: _, ...safeUser } = user;

      // Separate tenant data
      const tenant = user.tenant_id
        ? {
            id: user.tenant_id,
            name: user.tenant_name,
            slug: user.tenant_slug,
            status: user.tenant_status,
          }
        : null;

      // Clean up joined fields
      delete safeUser.tenant_name;
      delete safeUser.tenant_slug;
      delete safeUser.tenant_status;
      delete safeUser.tenant_settings;

      return {
        user: safeUser,
        tenant,
        permissions,
      };
    },
  };
}

module.exports = authService;
