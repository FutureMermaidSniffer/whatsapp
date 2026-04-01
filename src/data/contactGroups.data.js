'use strict';

function findById(db, id, tenantId) {
  return db('contact_groups').where({ id, tenant_id: tenantId }).first();
}

async function list(db, tenantId) {
  const groups = await db('contact_groups as cg')
    .where('cg.tenant_id', tenantId)
    .select('cg.*', db.raw('COUNT(cgm.contact_id)::int as member_count'))
    .leftJoin('contact_group_members as cgm', 'cg.id', 'cgm.group_id')
    .groupBy('cg.id')
    .orderBy('cg.name');
  return groups;
}

async function create(db, tenantId, data) {
  const [row] = await db('contact_groups')
    .insert({ tenant_id: tenantId, name: data.name, description: data.description || null, color: data.color || '#6B7280' })
    .returning('*');
  return row;
}

async function update(db, id, tenantId, data) {
  const allowed = ['name', 'description', 'color'];
  const updates = {};
  for (const k of allowed) if (data[k] !== undefined) updates[k] = data[k];
  updates.updated_at = db.fn.now();
  const [row] = await db('contact_groups').where({ id, tenant_id: tenantId }).update(updates).returning('*');
  return row;
}

async function remove(db, id, tenantId) {
  return db('contact_groups').where({ id, tenant_id: tenantId }).delete();
}

async function addMember(db, groupId, contactId) {
  await db('contact_group_members')
    .insert({ group_id: groupId, contact_id: contactId })
    .onConflict(['contact_id', 'group_id']).ignore();
}

async function removeMember(db, groupId, contactId) {
  return db('contact_group_members').where({ group_id: groupId, contact_id: contactId }).delete();
}

async function getMembers(db, groupId, tenantId) {
  return db('contacts as c')
    .join('contact_group_members as cgm', 'c.id', 'cgm.contact_id')
    .where('cgm.group_id', groupId)
    .where('c.tenant_id', tenantId)
    .select('c.*', 'cgm.added_at');
}

async function nameExists(db, tenantId, name, excludeId = null) {
  let q = db('contact_groups').where({ tenant_id: tenantId, name });
  if (excludeId) q = q.whereNot('id', excludeId);
  const row = await q.first();
  return !!row;
}

module.exports = { findById, list, create, update, remove, addMember, removeMember, getMembers, nameExists };
