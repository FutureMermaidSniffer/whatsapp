'use strict';

const { encrypt, decrypt } = require('../utils/encryption');

function findByTenantId(db, tenantId) {
  return db('whatsapp_accounts').where({ tenant_id: tenantId }).first();
}

async function findByTenantIdDecrypted(db, tenantId) {
  const row = await findByTenantId(db, tenantId);
  if (!row) return null;
  return { ...row, channel_token: decrypt(row.channel_token_encrypted) };
}

/**
 * Find a tenant's account by channel_id (used to route incoming webhooks).
 */
function findByChannelId(db, channelId) {
  return db('whatsapp_accounts').where({ channel_id: channelId }).first();
}

async function upsert(db, tenantId, data) {
  const existing = await findByTenantId(db, tenantId);

  const payload = {
    tenant_id: tenantId,
    channel_token_encrypted: encrypt(data.channelToken),
    channel_id: data.channelId || null,
    phone_number: data.phoneNumber || null,
    display_name: data.displayName || null,
    status: data.status || 'active',
    error_message: null,
    last_verified_at: db.fn.now(),
    updated_at: db.fn.now(),
  };

  if (existing) {
    const [row] = await db('whatsapp_accounts')
      .where({ tenant_id: tenantId })
      .update(payload)
      .returning('*');
    return row;
  }

  const [row] = await db('whatsapp_accounts')
    .insert({ ...payload, created_at: db.fn.now() })
    .returning('*');
  return row;
}

async function remove(db, tenantId) {
  return db('whatsapp_accounts').where({ tenant_id: tenantId }).delete();
}

async function updateStatus(db, tenantId, status, errorMessage = null) {
  return db('whatsapp_accounts')
    .where({ tenant_id: tenantId })
    .update({ status, error_message: errorMessage, updated_at: db.fn.now() });
}

function createWebhookLog(db, tenantId, eventType, payload, status = 'received', errorMessage = null) {
  return db('webhook_logs').insert({
    tenant_id: tenantId || null,
    event_type: eventType,
    payload: JSON.stringify(payload),
    status,
    error_message: errorMessage,
  });
}

module.exports = {
  findByTenantId,
  findByTenantIdDecrypted,
  findByChannelId,
  upsert,
  remove,
  updateStatus,
  createWebhookLog,
};
