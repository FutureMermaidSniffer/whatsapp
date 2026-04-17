'use strict';

const axios = require('axios');
const config = require('../config');
const waData = require('../data/whatsappAccounts.data');
const { NotFoundError, ValidationError } = require('../utils/AppError');

const WHAPI_BASE = 'https://gate.whapi.cloud';

/**
 * Make a Whapi REST API call.
 */
async function whapiRequest(method, path, channelToken, data = null) {
  const url = `${WHAPI_BASE}${path}`;
  const headers = { Authorization: `Bearer ${channelToken}`, 'Content-Type': 'application/json' };
  const response = await axios({ method, url, headers, data });
  return response.data;
}

/**
 * Register our webhook URL with the Whapi channel.
 * The webhook URL embeds the account ID so we can route incoming events.
 */
async function registerWebhook(channelToken, accountId) {
  if (!config.APP_URL) return; // skip in test if APP_URL not set

  const webhookUrl = `${config.APP_URL}/webhooks/whatsapp?aid=${accountId}`;
  try {
    await whapiRequest('PATCH', '/settings', channelToken, {
      webhooks: [
        {
          url: webhookUrl,
          events: [
            { type: 'messages', method: 'post' },
            { type: 'statuses', method: 'post' },
          ],
        },
      ],
    });
  } catch {
    // Non-fatal — webhook registration can be retried later
  }
}

// ── Multi-account management ───────────────────────────────────────────────────

/**
 * List all WhatsApp accounts for a tenant.
 */
async function listAccounts(db, tenantId) {
  return waData.listByTenantId(db, tenantId);
}

/**
 * Connect a new Whapi channel by validating the token via GET /health.
 * Creates a new account row (multiple numbers per tenant are allowed).
 */
async function connect(db, tenantId, { channelToken, label }) {
  let channelId, phoneNumber, displayName;

  try {
    const health = await whapiRequest('GET', '/health', channelToken);

    // Whapi returns { status, me: { id, name, phone } }
    if (!health.me) {
      throw new ValidationError('Channel not ready — pair the number in your Whapi dashboard first');
    }

    channelId = health.me.id || null;
    phoneNumber = health.me.phone || null;
    displayName = health.me.name || null;
  } catch (err) {
    if (err instanceof ValidationError) throw err;
    const msg = err.response?.data?.message || err.message;
    throw new ValidationError(`Whapi channel validation failed: ${msg}`);
  }

  // Check if this phone number is already connected by any tenant
  if (phoneNumber) {
    const existing = await waData.findByPhoneNumber(db, phoneNumber);
    if (existing) {
      throw new ValidationError(`Phone number ${phoneNumber} is already connected to another account`);
    }
  }

  const account = await waData.create(db, tenantId, {
    channelToken,
    channelId,
    phoneNumber,
    displayName,
    label: label || null,
    status: 'active',
  });

  // Register webhook asynchronously (non-blocking)
  registerWebhook(channelToken, account.id).catch(() => {});

  const { channel_token_encrypted: _enc, ...safe } = account;
  return safe;
}

/**
 * Get live status for a specific account.
 */
async function getStatus(db, tenantId, accountId) {
  const account = await waData.findByIdDecrypted(db, accountId, tenantId);
  if (!account) throw new NotFoundError('WhatsApp account');

  let liveStatus = 'unknown';
  let channelInfo = null;

  try {
    const health = await whapiRequest('GET', '/health', account.channel_token);
    liveStatus = health.status || 'active';
    channelInfo = health.me || null;
    await waData.updateStatus(db, accountId, 'active');
  } catch {
    liveStatus = 'error';
    await waData.updateStatus(db, accountId, 'error', 'Failed to verify with Whapi API');
  }

  const { channel_token: _t, channel_token_encrypted: _enc, ...safe } = account;
  return { connected: true, account: safe, liveStatus, channelInfo };
}

/**
 * Update label for a specific account.
 */
async function updateAccount(db, tenantId, accountId, { label }) {
  const account = await waData.findById(db, accountId, tenantId);
  if (!account) throw new NotFoundError('WhatsApp account');

  const updated = await waData.update(db, accountId, tenantId, { label });
  const { channel_token_encrypted: _enc, ...safe } = updated;
  return safe;
}

/**
 * Disconnect a specific account — removes stored credentials.
 */
async function disconnect(db, tenantId, accountId) {
  const account = await waData.findById(db, accountId, tenantId);
  if (!account) throw new NotFoundError('WhatsApp account');
  await waData.remove(db, accountId, tenantId);
}

/**
 * Send a test text message via a specific account.
 */
async function sendTestMessage(db, tenantId, accountId, toPhone) {
  const account = await waData.findByIdDecrypted(db, accountId, tenantId);
  if (!account) throw new NotFoundError('WhatsApp account');

  try {
    const result = await whapiRequest('POST', '/messages/text', account.channel_token, {
      to: toPhone,
      body: '👋 Test message from your WhatsApp marketing platform.',
    });
    const msgId = result.message?.id || result.id;
    return { messageId: msgId, status: 'sent' };
  } catch (err) {
    const msg = err.response?.data?.message || err.message;
    throw new ValidationError(`Failed to send test message: ${msg}`);
  }
}

/**
 * Send a message via a specific account (used by messaging service and campaigns).
 * Supports: text, image, video, document, audio, interactive, poll.
 */
async function sendMessage(db, tenantId, accountId, { to, type = 'text', body, mediaUrl, caption, mediaType, interactive, poll }) {
  const account = await waData.findByIdDecrypted(db, accountId, tenantId);
  if (!account) throw new NotFoundError('WhatsApp account');
  if (account.status !== 'active') throw new ValidationError('WhatsApp channel is not active');

  let endpoint, payload;

  switch (type) {
    case 'text':
      endpoint = '/messages/text';
      payload = { to, body };
      break;
    case 'image':
      endpoint = '/messages/image';
      payload = { to, image: { url: mediaUrl }, caption };
      break;
    case 'video':
      endpoint = '/messages/video';
      payload = { to, video: { url: mediaUrl }, caption };
      break;
    case 'document':
      endpoint = '/messages/document';
      payload = { to, document: { url: mediaUrl }, caption };
      break;
    case 'audio':
      endpoint = '/messages/audio';
      payload = { to, audio: { url: mediaUrl } };
      break;
    case 'interactive':
      endpoint = '/messages/interactive';
      payload = { to, interactive };
      break;
    case 'poll':
      endpoint = '/messages/poll';
      payload = { to, ...poll };
      break;
    default:
      throw new ValidationError(`Unsupported message type: ${type}`);
  }

  try {
    const result = await whapiRequest('POST', endpoint, account.channel_token, payload);
    return { messageId: result.message?.id || result.id, status: 'sent' };
  } catch (err) {
    const msg = err.response?.data?.message || err.message;
    throw new ValidationError(`Failed to send message: ${msg}`);
  }
}

/**
 * Process incoming Whapi webhook events.
 * Webhook URL format: /webhooks/whatsapp?aid=<accountId>
 * Resolves tenant from the account record.
 */
async function processWebhookEvent(db, accountId, body) {
  const eventType = body?.event?.type || 'unknown';

  // Look up the account to resolve the tenant
  let tenantId = null;
  if (accountId) {
    const account = await waData.findByIdGlobal(db, accountId);
    if (account) tenantId = account.tenant_id;
  }

  await waData.createWebhookLog(db, tenantId, accountId, eventType, body, 'received');

  // Handle incoming messages
  if (body.messages) {
    for (const message of body.messages) {
      await handleIncomingMessage(db, tenantId, accountId, message);
    }
  }

  // Handle status updates (delivered, read, failed)
  if (body.statuses) {
    for (const status of body.statuses) {
      await handleStatusUpdate(db, tenantId, accountId, status);
    }
  }
}

async function handleStatusUpdate(_db, _tenantId, _accountId, _status) {
  // Placeholder: will update message delivery status when conversations table exists
}

async function handleIncomingMessage(_db, _tenantId, _accountId, _message) {
  // Placeholder: will create/update conversations when conversations table exists
}

module.exports = { listAccounts, connect, getStatus, updateAccount, disconnect, sendTestMessage, sendMessage, processWebhookEvent };
