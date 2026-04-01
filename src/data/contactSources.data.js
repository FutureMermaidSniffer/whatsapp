'use strict';

function findById(db, id, tenantId) {
  return db('contact_sources').where({ id, tenant_id: tenantId }).first();
}

async function list(db, tenantId) {
  return db('contact_sources').where({ tenant_id: tenantId }).orderBy('name');
}

async function create(db, tenantId, data) {
  const [row] = await db('contact_sources')
    .insert({ tenant_id: tenantId, name: data.name, description: data.description || null })
    .returning('*');
  return row;
}

async function update(db, id, tenantId, data) {
  const updates = {};
  if (data.name !== undefined) updates.name = data.name;
  if (data.description !== undefined) updates.description = data.description;
  const [row] = await db('contact_sources').where({ id, tenant_id: tenantId }).update(updates).returning('*');
  return row;
}

async function remove(db, id, tenantId) {
  return db('contact_sources').where({ id, tenant_id: tenantId }).delete();
}

async function nameExists(db, tenantId, name, excludeId = null) {
  let q = db('contact_sources').where({ tenant_id: tenantId, name });
  if (excludeId) q = q.whereNot('id', excludeId);
  const row = await q.first();
  return !!row;
}

module.exports = { findById, list, create, update, remove, nameExists };
