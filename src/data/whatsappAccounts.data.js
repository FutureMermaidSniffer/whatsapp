'use strict';

const { encrypt, decrypt } = require('../utils/encryption');

// ── Single-record lookups ──────────────────────────────────────────────────────

/**
 * Find a single WhatsApp account by its ID (tenant-scoped).
 */
function findById(db, id, tenantId) {
  return db('whatsapp_accounts').where({ id, tenant_id: tenantId }).first();
}

/**
 * Find a single WhatsApp account by its ID (no tenant scope — for webhook routing).
 */
function findByIdGlobal(db, id) {
  return db('whatsapp_accounts').where({ id }).first();
}

/**
 * Find by ID and decrypt the channel token (tenant-scoped).
 */
async function findByIdDecrypted(db, id, tenantId) {
  const row = await findById(db, id, tenantId);
  if (!row) return null;
  return { ...row, channel_token: decrypt(row.channel_token_encrypted) };
}

/**
 * Find an account by channel_id (used to route incoming Whapi webhooks).
 */
function findByChannelId(db, channelId) {
  return db('whatsapp_accounts').where({ channel_id: channelId }).first();
}

/**
 * Find by phone_number (global uniqueness check).
 */
function findByPhoneNumber(db, phoneNumber) {
  return db('whatsapp_accounts').where({ phone_number: phoneNumber }).first();
}

// ── Multi-record queries ───────────────────────────────────────────────────────

/**
 * List all WhatsApp accounts for a tenant (safe fields only — no encrypted tokens).
 */
function listByTenantId(db, tenantId) {
  return db('whatsapp_accounts')
    .where({ tenant_id: tenantId })
    .select('id', 'tenant_id', 'channel_id', 'phone_number', 'display_name', 'label', 'status', 'error_message', 'last_verified_at', 'created_at', 'updated_at')
    .orderBy('created_at', 'asc');
}

/**
 * Count accounts for a tenant (used for plan-limit enforcement).
 */
async function countByTenantId(db, tenantId) {
  const [{ count }] = await db('whatsapp_accounts').where({ tenant_id: tenantId }).count('* as count');
  return parseInt(count, 10);
}

// ── Mutations ──────────────────────────────────────────────────────────────────

/**
 * Create a new WhatsApp account for a tenant.
 */
async function create(db, tenantId, data) {
  const [row] = await db('whatsapp_accounts')
    .insert({
      tenant_id: tenantId,
      channel_token_encrypted: encrypt(data.channelToken),
      channel_id: data.channelId || null,
      phone_number: data.phoneNumber || null,
      display_name: data.displayName || null,
      label: data.label || null,
      status: data.status || 'active',
      error_message: null,
      last_verified_at: db.fn.now(),
    })
    .returning('*');
  return row;
}

/**
 * Update an existing account's fields by ID (tenant-scoped).
 */
async function update(db, id, tenantId, data) {
  const patch = { updated_at: new Date() };
  if (data.channelToken !== undefined) patch.channel_token_encrypted = encrypt(data.channelToken);
  if (data.channelId !== undefined) patch.channel_id = data.channelId;
  if (data.phoneNumber !== undefined) patch.phone_number = data.phoneNumber;
  if (data.displayName !== undefined) patch.display_name = data.displayName;
  if (data.label !== undefined) patch.label = data.label;
  if (data.status !== undefined) patch.status = data.status;
  if (data.errorMessage !== undefined) patch.error_message = data.errorMessage;
  if (data.lastVerifiedAt !== undefined) patch.last_verified_at = data.lastVerifiedAt;

  const [row] = await db('whatsapp_accounts')
    .where({ id, tenant_id: tenantId })
    .update(patch)
    .returning('*');
  return row;
}

/**
 * Remove an account by ID (tenant-scoped).
 */
function remove(db, id, tenantId) {
  return db('whatsapp_accounts').where({ id, tenant_id: tenantId }).delete();
}

/**
 * Update status for a specific account by ID.
 */
function updateStatus(db, id, status, errorMessage = null) {
  return db('whatsapp_accounts')
    .where({ id })
    .update({ status, error_message: errorMessage, updated_at: new Date() });
}

// ── Webhook logs ───────────────────────────────────────────────────────────────

function createWebhookLog(db, tenantId, accountId, eventType, payload, status = 'received', errorMessage = null) {
  return db('webhook_logs').insert({
    tenant_id: tenantId || null,
    whatsapp_account_id: accountId || null,
    event_type: eventType,
    payload: JSON.stringify(payload),
    status,
    error_message: errorMessage,
  });
}

module.exports = {
  findById,
  findByIdGlobal,
  findByIdDecrypted,
  findByChannelId,
  findByPhoneNumber,
  listByTenantId,
  countByTenantId,
  create,
  update,
  remove,
  updateStatus,
  createWebhookLog,
};
