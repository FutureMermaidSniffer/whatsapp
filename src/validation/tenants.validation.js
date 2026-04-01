/**
 * Zod validation schemas for tenant management.
 */
const { z } = require('zod');

const createTenantSchema = {
  body: z.object({
    name: z.string().min(1, 'Tenant name is required').max(255),
    companyName: z.string().max(255).optional(),
    slug: z.string().regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with dashes').max(100).optional(),
    email: z.string().email('Valid email is required'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    firstname: z.string().max(100).optional(),
    lastname: z.string().max(100).optional(),
    phone: z.string().max(20).optional(),
    country: z.string().max(100).optional(),
    timezone: z.string().max(50).optional(),
    address: z.string().max(500).optional(),
    planId: z.string().uuid('Plan ID must be a valid UUID').optional(),
  }),
};

const updateTenantSchema = {
  params: z.object({
    id: z.string().uuid('Tenant ID must be a valid UUID'),
  }),
  body: z.object({
    name: z.string().min(1).max(255).optional(),
    slug: z.string().regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with dashes').max(100).optional(),
    company_name: z.string().max(255).optional(),
    country: z.string().max(100).optional(),
    timezone: z.string().max(50).optional(),
    address: z.string().max(500).optional(),
    phone: z.string().max(20).optional(),
    email: z.string().email().optional(),
    settings: z.record(z.any()).optional(),
  }),
};

const changeStatusSchema = {
  params: z.object({
    id: z.string().uuid('Tenant ID must be a valid UUID'),
  }),
  body: z.object({
    status: z.enum(['active', 'inactive', 'suspended'], {
      required_error: 'Status is required',
      invalid_type_error: 'Status must be active, inactive, or suspended',
    }),
  }),
};

const tenantIdParamSchema = {
  params: z.object({
    id: z.string().uuid('Tenant ID must be a valid UUID'),
  }),
};

module.exports = {
  createTenantSchema,
  updateTenantSchema,
  changeStatusSchema,
  tenantIdParamSchema,
};
