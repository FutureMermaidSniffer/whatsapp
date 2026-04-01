'use strict';

function findById(db, id, tenantId) {
  return db('contact_statuses').where({ id, tenant_id: tenantId }).first();
}

async function list(db, tenantId) {
  return db('contact_statuses').where({ tenant_id: tenantId }).orderBy('sort_order').orderBy('name');
}

async function create(db, tenantId, data) {
  const [row] = await db('contact_statuses')
    .insert({
      tenant_id: tenantId,
      name: data.name,
      color: data.color || '#6B7280',
      sort_order: data.sort_order || 0,
    })
    .returning('*');
  return row;
}

async function update(db, id, tenantId, data) {
  const allowed = ['name', 'color', 'sort_order'];
  const updates = {};
  for (const k of allowed) if (data[k] !== undefined) updates[k] = data[k];
  const [row] = await db('contact_statuses').where({ id, tenant_id: tenantId }).update(updates).returning('*');
  return row;
}

async function remove(db, id, tenantId) {
  return db('contact_statuses').where({ id, tenant_id: tenantId }).delete();
}

async function nameExists(db, tenantId, name, excludeId = null) {
  let q = db('contact_statuses').where({ tenant_id: tenantId, name });
  if (excludeId) q = q.whereNot('id', excludeId);
  const row = await q.first();
  return !!row;
}

module.exports = { findById, list, create, update, remove, nameExists };
