'use strict';

const templatesData = require('../data/templates.data');
const { AppError } = require('../utils/AppError');

/**
 * List templates for a tenant.
 */
async function listTemplates(db, tenantId, opts) {
  return templatesData.list(db, tenantId, opts);
}

/**
 * Get a single template by ID.
 */
async function getTemplate(db, tenantId, id) {
  const template = await templatesData.findById(db, id, tenantId);
  if (!template) throw new AppError('Template not found', 404);
  return template;
}

/**
 * Create a new template.
 * Enforces unique name within a tenant.
 */
async function createTemplate(db, tenantId, userId, data) {
  const existing = await templatesData.findByName(db, data.name, tenantId);
  if (existing) {
    throw new AppError(`A template named "${data.name}" already exists`, 409);
  }
  return templatesData.create(db, tenantId, userId, data);
}

/**
 * Update an existing template.
 * If name changes, enforces uniqueness.
 */
async function updateTemplate(db, tenantId, id, data) {
  const existing = await templatesData.findById(db, id, tenantId);
  if (!existing) throw new AppError('Template not found', 404);

  if (data.name && data.name !== existing.name) {
    const nameConflict = await templatesData.findByName(db, data.name, tenantId);
    if (nameConflict) {
      throw new AppError(`A template named "${data.name}" already exists`, 409);
    }
  }

  const updated = await templatesData.update(db, id, tenantId, data);
  return updated;
}

/**
 * Delete a template.
 */
async function deleteTemplate(db, tenantId, id) {
  const existing = await templatesData.findById(db, id, tenantId);
  if (!existing) throw new AppError('Template not found', 404);
  await templatesData.remove(db, id, tenantId);
}

module.exports = { listTemplates, getTemplate, createTemplate, updateTemplate, deleteTemplate };
