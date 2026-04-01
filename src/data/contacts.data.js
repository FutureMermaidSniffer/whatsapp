'use strict';

/**
 * @param {import('knex').Knex} db
 */

function findById(db, id, tenantId) {
  return db('contacts')
    .where({ id, tenant_id: tenantId })
    .first();
}

function findByPhone(db, phone, tenantId) {
  return db('contacts')
    .where({ phone, tenant_id: tenantId })
    .first();
}

async function list(db, tenantId, { page = 1, limit = 20, search, type, groupId, sourceId, statusId, optedIn, dnd } = {}) {
  const offset = (page - 1) * limit;

  let query = db('contacts as c')
    .where('c.tenant_id', tenantId)
    .select(
      'c.*',
      db.raw("CONCAT(c.firstname, ' ', c.lastname) as full_name"),
      'cs.name as source_name',
      'cst.name as status_name',
      'cst.color as status_color'
    )
    .leftJoin('contact_sources as cs', 'c.source_id', 'cs.id')
    .leftJoin('contact_statuses as cst', 'c.status_id', 'cst.id')
    .orderBy('c.created_at', 'desc');

  if (search) {
    const term = `%${search}%`;
    query = query.where(function () {
      this.whereLike('c.phone', term)
        .orWhereLike('c.firstname', term)
        .orWhereLike('c.lastname', term)
        .orWhereLike('c.email', term);
    });
  }

  if (type) query = query.where('c.type', type);
  if (sourceId) query = query.where('c.source_id', sourceId);
  if (statusId) query = query.where('c.status_id', statusId);
  if (typeof optedIn === 'boolean') query = query.where('c.opted_in', optedIn);
  if (typeof dnd === 'boolean') query = query.where('c.dnd', dnd);

  if (groupId) {
    query = query.join('contact_group_members as cgm', 'c.id', 'cgm.contact_id')
      .where('cgm.group_id', groupId);
  }

  const [{ count }] = await db('contacts as c')
    .where('c.tenant_id', tenantId)
    .modify((qb) => {
      if (search) {
        const term = `%${search}%`;
        qb.where(function () {
          this.whereLike('c.phone', term)
            .orWhereLike('c.firstname', term)
            .orWhereLike('c.lastname', term)
            .orWhereLike('c.email', term);
        });
      }
      if (type) qb.where('c.type', type);
      if (sourceId) qb.where('c.source_id', sourceId);
      if (statusId) qb.where('c.status_id', statusId);
      if (typeof optedIn === 'boolean') qb.where('c.opted_in', optedIn);
      if (typeof dnd === 'boolean') qb.where('c.dnd', dnd);
      if (groupId) {
        qb.join('contact_group_members as cgm', 'c.id', 'cgm.contact_id')
          .where('cgm.group_id', groupId);
      }
    })
    .count('c.id as count');

  const rows = await query.limit(limit).offset(offset);
  return { rows, total: Number(count), page, limit };
}

async function create(db, tenantId, data) {
  const [row] = await db('contacts')
    .insert({
      tenant_id: tenantId,
      phone: data.phone,
      email: data.email || null,
      firstname: data.firstname || null,
      lastname: data.lastname || null,
      type: data.type || 'lead',
      source_id: data.source_id || null,
      status_id: data.status_id || null,
      country: data.country || null,
      avatar_url: data.avatar_url || null,
      custom_fields: data.custom_fields ? JSON.stringify(data.custom_fields) : '{}',
      opted_in: data.opted_in !== undefined ? data.opted_in : true,
      dnd: data.dnd !== undefined ? data.dnd : false,
    })
    .returning('*');
  return row;
}

async function update(db, id, tenantId, data) {
  const allowed = ['phone', 'email', 'firstname', 'lastname', 'type', 'source_id', 'status_id', 'country', 'avatar_url', 'custom_fields', 'opted_in', 'dnd'];
  const updates = {};
  for (const key of allowed) {
    if (data[key] !== undefined) updates[key] = data[key];
  }
  if (data.custom_fields !== undefined) updates.custom_fields = JSON.stringify(data.custom_fields);
  updates.updated_at = db.fn.now();

  const [row] = await db('contacts')
    .where({ id, tenant_id: tenantId })
    .update(updates)
    .returning('*');
  return row;
}

async function remove(db, id, tenantId) {
  return db('contacts').where({ id, tenant_id: tenantId }).delete();
}

async function countByTenant(db, tenantId) {
  const [{ count }] = await db('contacts').where({ tenant_id: tenantId }).count('id as count');
  return Number(count);
}

async function optOut(db, id, tenantId) {
  const [row] = await db('contacts')
    .where({ id, tenant_id: tenantId })
    .update({ opted_in: false, opted_out_at: db.fn.now(), updated_at: db.fn.now() })
    .returning('*');
  return row;
}

async function bulkUpsert(db, tenantId, contacts) {
  const results = { created: 0, updated: 0, errors: [] };

  for (const c of contacts) {
    try {
      const existing = await findByPhone(db, c.phone, tenantId);
      if (existing) {
        await update(db, existing.id, tenantId, c);
        results.updated++;
      } else {
        await create(db, tenantId, c);
        results.created++;
      }
    } catch (err) {
      results.errors.push({ phone: c.phone, error: err.message });
    }
  }

  return results;
}

module.exports = { findById, findByPhone, list, create, update, remove, countByTenant, optOut, bulkUpsert };
