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
 * Called after connect so the channel sends events to us.
 */
async function registerWebhook(channelToken, tenantId) {
  if (!config.APP_URL) return; // skip in test if APP_URL not set

  const webhookUrl = `${config.APP_URL}/webhooks/whatsapp?tid=${tenantId}`;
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

/**
 * Connect a Whapi channel by validating the token via GET /health.
 */
async function connect(db, tenantId, { channelToken }) {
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

  const account = await waData.upsert(db, tenantId, {
    channelToken,
    channelId,
    phoneNumber,
    displayName,
    status: 'active',
  });

  // Register webhook asynchronously (non-blocking)
  registerWebhook(channelToken, tenantId).catch(() => {});

  const { channel_token_encrypted: _enc, ...safe } = account;
  return safe;
}

/**
 * Get current channel status — re-verifies with Whapi live.
 */
async function getStatus(db, tenantId) {
  const account = await waData.findByTenantIdDecrypted(db, tenantId);
  if (!account) return { connected: false };

  let liveStatus = 'unknown';
  let channelInfo = null;

  try {
    const health = await whapiRequest('GET', '/health', account.channel_token);
    liveStatus = health.status || 'active';
    channelInfo = health.me || null;
    await waData.updateStatus(db, tenantId, 'active');
  } catch {
    liveStatus = 'error';
    await waData.updateStatus(db, tenantId, 'error', 'Failed to verify with Whapi API');
  }

  const { channel_token: _t, channel_token_encrypted: _enc, ...safe } = account;
  return { connected: true, account: safe, liveStatus, channelInfo };
}

/**
 * Disconnect — removes the stored channel credentials.
 */
async function disconnect(db, tenantId) {
  const account = await waData.findByTenantId(db, tenantId);
  if (!account) throw new NotFoundError('WhatsApp account');
  await waData.remove(db, tenantId);
}

/**
 * Send a test text message via Whapi.
 * (No template approval needed — can send any text.)
 */
async function sendTestMessage(db, tenantId, toPhone) {
  const account = await waData.findByTenantIdDecrypted(db, tenantId);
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
 * Send a message on behalf of a tenant (used by messaging service and campaigns).
 * Supports: text, image, video, document, audio, location, interactive, poll.
 */
async function sendMessage(db, tenantId, { to, type = 'text', body, mediaUrl, caption, mediaType, interactive, poll }) {
  const account = await waData.findByTenantIdDecrypted(db, tenantId);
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
 * Webhook URL format: /webhooks/whatsapp?tid=<tenantId>
 */
async function processWebhookEvent(db, tenantId, body) {
  const eventType = body?.event?.type || 'unknown';

  await waData.createWebhookLog(db, tenantId, eventType, body, 'received');

  // Handle incoming messages
  if (body.messages) {
    for (const message of body.messages) {
      await handleIncomingMessage(db, tenantId, message);
    }
  }

  // Handle status updates (delivered, read, failed)
  if (body.statuses) {
    for (const status of body.statuses) {
      await handleStatusUpdate(db, tenantId, status);
    }
  }
}

async function handleStatusUpdate(_db, _tenantId, _status) {
  // Placeholder: will update message delivery status when conversations table exists (Step 9)
}

async function handleIncomingMessage(_db, _tenantId, _message) {
  // Placeholder: will create/update conversations when conversations table exists (Step 9)
}

module.exports = { connect, getStatus, disconnect, sendTestMessage, sendMessage, processWebhookEvent };
