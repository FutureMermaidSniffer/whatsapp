'use strict';

/**
 * Data access layer for templates.
 *
 * @param {import('knex').Knex} db
 */

function findById(db, id, tenantId) {
  return db('templates').where({ id, tenant_id: tenantId }).first();
}

function findByName(db, name, tenantId) {
  return db('templates').where({ name, tenant_id: tenantId }).first();
}

/**
 * List templates for a tenant with optional filters.
 */
async function list(db, tenantId, { page = 1, limit = 20, search, category, status, language } = {}) {
  const offset = (page - 1) * limit;

  const applyFilters = (qb) => {
    qb.where('t.tenant_id', tenantId);
    if (search) {
      const term = `%${search}%`;
      qb.where(function () {
        this.whereLike('t.name', term).orWhereLike('t.body', term);
      });
    }
    if (category) qb.where('t.category', category);
    if (status) qb.where('t.status', status);
    if (language) qb.where('t.language', language);
  };

  const [{ count }] = await db('templates as t').modify(applyFilters).count('t.id as count');

  const rows = await db('templates as t')
    .modify(applyFilters)
    .select('t.*')
    .orderBy('t.created_at', 'desc')
    .offset(offset)
    .limit(limit);

  return {
    data: rows,
    pagination: {
      page,
      limit,
      total: Number(count),
      pages: Math.ceil(Number(count) / limit),
    },
  };
}

/**
 * Create a new template.
 */
async function create(db, tenantId, userId, data) {
  const [row] = await db('templates')
    .insert({
      tenant_id: tenantId,
      created_by: userId,
      name: data.name,
      category: data.category || 'marketing',
      language: data.language || 'en',
      body: data.body,
      variables: JSON.stringify(data.variables || []),
      header: data.header ? JSON.stringify(data.header) : null,
      footer: data.footer || null,
      status: data.status || 'active',
    })
    .returning('*');
  return row;
}

/**
 * Update an existing template.
 */
async function update(db, id, tenantId, data) {
  const patch = { updated_at: new Date() };
  if (data.name !== undefined) patch.name = data.name;
  if (data.category !== undefined) patch.category = data.category;
  if (data.language !== undefined) patch.language = data.language;
  if (data.body !== undefined) patch.body = data.body;
  if (data.variables !== undefined) patch.variables = JSON.stringify(data.variables);
  if (data.header !== undefined) patch.header = data.header ? JSON.stringify(data.header) : null;
  if (data.footer !== undefined) patch.footer = data.footer;
  if (data.status !== undefined) patch.status = data.status;

  const [row] = await db('templates')
    .where({ id, tenant_id: tenantId })
    .update(patch)
    .returning('*');
  return row;
}

/**
 * Soft-delete a template by removing it.
 */
function remove(db, id, tenantId) {
  return db('templates').where({ id, tenant_id: tenantId }).delete();
}

module.exports = { findById, findByName, list, create, update, remove };
