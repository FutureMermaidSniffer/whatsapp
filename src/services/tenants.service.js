/**
 * Tenants service — Admin CRUD, status management, impersonation.
 */
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const config = require('../config');
const {
  NotFoundError,
  ConflictError,
  ValidationError,
} = require('../utils/AppError');

function tenantsService({ tenantsData, usersData, subscriptionsData, auditLogsData }) {
  /**
   * Generate a URL-safe slug from a name.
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
     * List tenants with pagination, filtering, and search.
     */
    async list({ page, limit, status, search }) {
      return tenantsData.list({ page, limit, status, search });
    },

    /**
     * Get a single tenant by ID with subscription and usage details.
     */
    async getById(id) {
      const tenant = await tenantsData.findByIdWithDetails(id);
      if (!tenant) throw new NotFoundError('Tenant');
      return tenant;
    },

    /**
     * Create a new tenant + tenant_admin user.
     * Optionally assign a plan.
     */
    async create({ name, companyName, slug, email, password, firstname, lastname, phone, country, timezone, address, planId, adminUserId }) {
      // Generate slug if not provided
      if (!slug) {
        slug = slugify(companyName || name);
      }

      // Ensure slug is unique
      let finalSlug = slug;
      let suffix = 0;
      while (await tenantsData.slugExists(finalSlug)) {
        suffix++;
        finalSlug = `${slug}-${suffix}`;
      }

      // Check if email already exists
      const existingUser = await usersData.findByEmail(email);
      if (existingUser) {
        throw new ConflictError('Email is already registered');
      }

      // Create tenant
      const tenant = await tenantsData.create({
        name,
        slug: finalSlug,
        company_name: companyName || null,
        country: country || null,
        timezone: timezone || 'UTC',
        address: address || null,
        phone: phone || null,
        email: email || null,
      });

      // Hash password and create tenant_admin user
      const passwordHash = await bcrypt.hash(password, 12);
      const user = await usersData.create({
        email,
        password_hash: passwordHash,
        firstname: firstname || name,
        lastname: lastname || '',
        phone: phone || null,
        role: 'tenant_admin',
        tenant_id: tenant.id,
      });

      // Assign plan if provided
      let subscription = null;
      if (planId && subscriptionsData) {
        subscription = await subscriptionsData.assign({
          tenantId: tenant.id,
          planId,
          status: 'active',
          startsAt: new Date(),
          assignedBy: adminUserId,
        });
      }

      // Strip password from response
      const { password_hash: _, ...safeUser } = user;

      return {
        tenant,
        admin: safeUser,
        subscription,
      };
    },

    /**
     * Update tenant details.
     */
    async update(id, fields) {
      const existing = await tenantsData.findById(id);
      if (!existing) throw new NotFoundError('Tenant');

      // If slug is being changed, check uniqueness
      if (fields.slug && fields.slug !== existing.slug) {
        const slugTaken = await tenantsData.slugExists(fields.slug);
        if (slugTaken) throw new ConflictError('Slug is already in use');
      }

      // Only allow updating specific fields
      const allowedFields = {};
      const allowed = ['name', 'slug', 'company_name', 'country', 'timezone', 'address', 'phone', 'email', 'settings'];
      for (const key of allowed) {
        if (fields[key] !== undefined) {
          allowedFields[key] = fields[key];
        }
      }

      if (Object.keys(allowedFields).length === 0) {
        return existing;
      }

      return tenantsData.update(id, allowedFields);
    },

    /**
     * Delete a tenant. Guards: must not have an active subscription.
     */
    async delete(id) {
      const tenant = await tenantsData.findById(id);
      if (!tenant) throw new NotFoundError('Tenant');

      const hasActiveSub = await tenantsData.hasActiveSubscription(id);
      if (hasActiveSub) {
        throw new ConflictError('Cannot delete tenant with active subscription. Cancel the subscription first.');
      }

      await tenantsData.delete(id);
      return { deleted: true };
    },

    /**
     * Change tenant status (active/inactive/suspended).
     */
    async changeStatus(id, status) {
      const tenant = await tenantsData.findById(id);
      if (!tenant) throw new NotFoundError('Tenant');

      return tenantsData.update(id, { status });
    },

    /**
     * Impersonate a tenant admin — returns a JWT as the tenant's admin user.
     * Logged in audit_logs.
     */
    async impersonate(tenantId, adminUserId, ipAddress) {
      const tenant = await tenantsData.findById(tenantId);
      if (!tenant) throw new NotFoundError('Tenant');

      // Find the tenant_admin user for this tenant
      const tenantAdmin = await usersData.findTenantAdmin(tenantId);
      if (!tenantAdmin) {
        throw new NotFoundError('Tenant admin user');
      }

      // Generate an access token as this tenant admin (shorter expiry for impersonation)
      const accessToken = jwt.sign(
        {
          sub: tenantAdmin.id,
          email: tenantAdmin.email,
          role: tenantAdmin.role,
          tenantId: tenant.id,
          impersonatedBy: adminUserId,
        },
        config.JWT_SECRET,
        { expiresIn: '1h' }
      );

      // Create audit log entry
      await auditLogsData.create({
        userId: adminUserId,
        tenantId: tenant.id,
        action: 'impersonate',
        entityType: 'tenant',
        entityId: tenant.id,
        newValues: { impersonated_user: tenantAdmin.id },
        ipAddress,
      });

      return {
        accessToken,
        tenant: {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
        },
        impersonatedUser: {
          id: tenantAdmin.id,
          email: tenantAdmin.email,
          firstname: tenantAdmin.firstname,
          lastname: tenantAdmin.lastname,
        },
      };
    },
  };
}

module.exports = tenantsService;
