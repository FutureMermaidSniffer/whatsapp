const { Router } = require('express');
const multer = require('multer');
const { authenticate } = require('../middleware/authenticate');
const resolveTenant = require('../middleware/resolveTenant');
const { checkPlanLimit } = require('../middleware/checkPlanLimit');
const validate = require('../middleware/validate');
const subscriptionsControllerFactory = require('../controllers/subscriptions.controller');
const subscriptionsServiceFactory = require('../services/subscriptions.service');
const subscriptionsDataFactory = require('../data/subscriptions.data');
const plansDataFactory = require('../data/plans.data');
const tenantsDataFactory = require('../data/tenants.data');
const contactsCtrl = require('../controllers/contacts.controller');
const whatsappCtrl = require('../controllers/whatsapp.controller');
const templatesCtrl = require('../controllers/templates.controller');
const {
  createTemplateSchema, updateTemplateSchema, templateIdSchema,
} = require('../validation/templates.validation');
const {
  createContactSchema, updateContactSchema,
  createGroupSchema, updateGroupSchema, addMemberSchema,
  createSourceSchema, updateSourceSchema,
  createStatusSchema, updateStatusSchema,
  createNoteSchema,
} = require('../validation/contacts.validation');
const { connectSchema, updateAccountSchema, accountIdParamSchema, testMessageSchema } = require('../validation/whatsapp.validation');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

function createTenantRoutes(db) {
  const router = Router();

  // Attach db to every request through this router
  router.use((req, _res, next) => { req.db = db; next(); });

  const subscriptionsData = subscriptionsDataFactory(db);
  const plansData = plansDataFactory(db);
  const tenantsData = tenantsDataFactory(db);
  const subscriptionsSvc = subscriptionsServiceFactory({ subscriptionsData, plansData, tenantsData });
  const subsCtrl = subscriptionsControllerFactory(subscriptionsSvc, db);

  // Shorthand for tenant-scoped auth middleware chain
  const tenantAuth = [authenticate, resolveTenant(db)];

  // ── Subscription ─────────────────────────────────────────────────────────────
  router.get('/api/v1/:tenantSlug/subscription', ...tenantAuth, subsCtrl.getOwn);

  // ── Contacts ──────────────────────────────────────────────────────────────────
  router.get('/api/v1/:tenantSlug/contacts', ...tenantAuth, contactsCtrl.listContacts);
  router.post('/api/v1/:tenantSlug/contacts', ...tenantAuth, checkPlanLimit(db, 'contacts'), validate(createContactSchema), contactsCtrl.createContact);
  router.get('/api/v1/:tenantSlug/contacts/:id', ...tenantAuth, contactsCtrl.getContact);
  router.put('/api/v1/:tenantSlug/contacts/:id', ...tenantAuth, validate(updateContactSchema), contactsCtrl.updateContact);
  router.delete('/api/v1/:tenantSlug/contacts/:id', ...tenantAuth, contactsCtrl.deleteContact);
  router.post('/api/v1/:tenantSlug/contacts/:id/opt-out', ...tenantAuth, contactsCtrl.optOutContact);
  router.post('/api/v1/:tenantSlug/contacts/import', ...tenantAuth, upload.single('file'), contactsCtrl.importContacts);

  // ── Contact Notes ─────────────────────────────────────────────────────────────
  router.get('/api/v1/:tenantSlug/contacts/:id/notes', ...tenantAuth, contactsCtrl.listNotes);
  router.post('/api/v1/:tenantSlug/contacts/:id/notes', ...tenantAuth, validate(createNoteSchema), contactsCtrl.createNote);
  router.delete('/api/v1/:tenantSlug/contacts/:id/notes/:noteId', ...tenantAuth, contactsCtrl.deleteNote);

  // ── Groups ────────────────────────────────────────────────────────────────────
  router.get('/api/v1/:tenantSlug/groups', ...tenantAuth, contactsCtrl.listGroups);
  router.post('/api/v1/:tenantSlug/groups', ...tenantAuth, validate(createGroupSchema), contactsCtrl.createGroup);
  router.get('/api/v1/:tenantSlug/groups/:id', ...tenantAuth, contactsCtrl.getGroup);
  router.put('/api/v1/:tenantSlug/groups/:id', ...tenantAuth, validate(updateGroupSchema), contactsCtrl.updateGroup);
  router.delete('/api/v1/:tenantSlug/groups/:id', ...tenantAuth, contactsCtrl.deleteGroup);
  router.get('/api/v1/:tenantSlug/groups/:id/members', ...tenantAuth, contactsCtrl.listGroupMembers);
  router.post('/api/v1/:tenantSlug/groups/:id/members', ...tenantAuth, validate(addMemberSchema), contactsCtrl.addGroupMember);
  router.delete('/api/v1/:tenantSlug/groups/:id/members/:contactId', ...tenantAuth, contactsCtrl.removeGroupMember);

  // ── Sources ───────────────────────────────────────────────────────────────────
  router.get('/api/v1/:tenantSlug/sources', ...tenantAuth, contactsCtrl.listSources);
  router.post('/api/v1/:tenantSlug/sources', ...tenantAuth, validate(createSourceSchema), contactsCtrl.createSource);
  router.put('/api/v1/:tenantSlug/sources/:id', ...tenantAuth, validate(updateSourceSchema), contactsCtrl.updateSource);
  router.delete('/api/v1/:tenantSlug/sources/:id', ...tenantAuth, contactsCtrl.deleteSource);

  // ── Statuses ──────────────────────────────────────────────────────────────────
  router.get('/api/v1/:tenantSlug/statuses', ...tenantAuth, contactsCtrl.listStatuses);
  router.post('/api/v1/:tenantSlug/statuses', ...tenantAuth, validate(createStatusSchema), contactsCtrl.createStatus);
  router.put('/api/v1/:tenantSlug/statuses/:id', ...tenantAuth, validate(updateStatusSchema), contactsCtrl.updateStatus);
  router.delete('/api/v1/:tenantSlug/statuses/:id', ...tenantAuth, contactsCtrl.deleteStatus);

  // ── WhatsApp Accounts (multi-number) ────────────────────────────────────────
  router.get('/api/v1/:tenantSlug/whatsapp', ...tenantAuth, whatsappCtrl.listAccounts);
  router.post('/api/v1/:tenantSlug/whatsapp/connect', ...tenantAuth, checkPlanLimit(db, 'whatsapp_numbers'), validate(connectSchema), whatsappCtrl.connect);
  router.get('/api/v1/:tenantSlug/whatsapp/:accountId/status', ...tenantAuth, validate(accountIdParamSchema), whatsappCtrl.getStatus);
  router.patch('/api/v1/:tenantSlug/whatsapp/:accountId', ...tenantAuth, validate(updateAccountSchema), whatsappCtrl.updateAccount);
  router.post('/api/v1/:tenantSlug/whatsapp/:accountId/disconnect', ...tenantAuth, validate(accountIdParamSchema), whatsappCtrl.disconnect);
  router.post('/api/v1/:tenantSlug/whatsapp/:accountId/test-message', ...tenantAuth, validate(testMessageSchema), whatsappCtrl.sendTestMessage);

  // ── Templates ─────────────────────────────────────────────────────────────────
  router.get('/api/v1/:tenantSlug/templates', ...tenantAuth, templatesCtrl.listTemplates);
  router.post('/api/v1/:tenantSlug/templates', ...tenantAuth, validate(createTemplateSchema), templatesCtrl.createTemplate);
  router.get('/api/v1/:tenantSlug/templates/:id', ...tenantAuth, validate(templateIdSchema), templatesCtrl.getTemplate);
  router.put('/api/v1/:tenantSlug/templates/:id', ...tenantAuth, validate(updateTemplateSchema), templatesCtrl.updateTemplate);
  router.delete('/api/v1/:tenantSlug/templates/:id', ...tenantAuth, validate(templateIdSchema), templatesCtrl.deleteTemplate);

  return router;
}

module.exports = createTenantRoutes;
