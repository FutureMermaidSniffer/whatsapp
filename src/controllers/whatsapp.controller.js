'use strict';

const crypto = require('crypto');
const config = require('../config');
const whatsappService = require('../services/whatsapp.service');

// ── Tenant-scoped WhatsApp endpoints ─────────────────────────────────────────

/**
 * GET /api/v1/:tenantSlug/whatsapp — List all connected numbers.
 */
async function listAccounts(req, res, next) {
  try {
    const accounts = await whatsappService.listAccounts(req.db, req.tenant.id);
    res.json({ success: true, data: accounts });
  } catch (err) { next(err); }
}

/**
 * POST /api/v1/:tenantSlug/whatsapp/connect — Connect a new number.
 */
async function connect(req, res, next) {
  try {
    const account = await whatsappService.connect(req.db, req.tenant.id, req.body);
    res.status(201).json({ success: true, data: account });
  } catch (err) { next(err); }
}

/**
 * GET /api/v1/:tenantSlug/whatsapp/:accountId/status — Live status for one number.
 */
async function getStatus(req, res, next) {
  try {
    const status = await whatsappService.getStatus(req.db, req.tenant.id, req.params.accountId);
    res.json({ success: true, data: status });
  } catch (err) { next(err); }
}

/**
 * PATCH /api/v1/:tenantSlug/whatsapp/:accountId — Update label.
 */
async function updateAccount(req, res, next) {
  try {
    const account = await whatsappService.updateAccount(req.db, req.tenant.id, req.params.accountId, req.body);
    res.json({ success: true, data: account });
  } catch (err) { next(err); }
}

/**
 * POST /api/v1/:tenantSlug/whatsapp/:accountId/disconnect — Disconnect one number.
 */
async function disconnect(req, res, next) {
  try {
    await whatsappService.disconnect(req.db, req.tenant.id, req.params.accountId);
    res.json({ success: true, message: 'WhatsApp channel disconnected' });
  } catch (err) { next(err); }
}

/**
 * POST /api/v1/:tenantSlug/whatsapp/:accountId/test-message — Send test message via one number.
 */
async function sendTestMessage(req, res, next) {
  try {
    const result = await whatsappService.sendTestMessage(req.db, req.tenant.id, req.params.accountId, req.body.phone);
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
}

// ── Public webhook endpoints ──────────────────────────────────────────────────

/**
 * GET /webhooks/whatsapp — Whapi webhook verification (if needed).
 * Also supports Meta-style hub.challenge for any other provider.
 */
function verifyWebhook(req, res) {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === config.WHATSAPP_VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.status(403).json({ error: 'Verification failed' });
}

/**
 * POST /webhooks/whatsapp?aid=<accountId> — Receive Whapi events.
 * Account is identified via the `aid` query param embedded when we registered the webhook.
 * The tenant is resolved from the account record in the DB.
 */
async function receiveWebhook(req, res, next) {
  try {
    // Optional: verify Whapi signature header
    const signature = req.headers['x-hub-signature-256'];
    if (config.WHATSAPP_APP_SECRET && signature) {
      const expected = `sha256=${crypto
        .createHmac('sha256', config.WHATSAPP_APP_SECRET)
        .update(JSON.stringify(req.body))
        .digest('hex')}`;
      if (signature !== expected) {
        return res.status(401).json({ error: 'Invalid signature' });
      }
    }

    // Respond immediately
    res.sendStatus(200);

    // Route to tenant by account ID query param
    const accountId = req.query.aid || null;
    if (req.db && Object.keys(req.body).length > 0) {
      whatsappService.processWebhookEvent(req.db, accountId, req.body).catch(() => {});
    }
  } catch (err) { next(err); }
}

module.exports = { listAccounts, connect, getStatus, updateAccount, disconnect, sendTestMessage, verifyWebhook, receiveWebhook };
