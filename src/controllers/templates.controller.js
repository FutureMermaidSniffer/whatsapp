'use strict';

const templatesService = require('../services/templates.service');

async function listTemplates(req, res, next) {
  try {
    const result = await templatesService.listTemplates(req.db, req.tenant.id, req.query);
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
}

async function getTemplate(req, res, next) {
  try {
    const template = await templatesService.getTemplate(req.db, req.tenant.id, req.params.id);
    res.json({ success: true, data: template });
  } catch (err) { next(err); }
}

async function createTemplate(req, res, next) {
  try {
    const template = await templatesService.createTemplate(
      req.db, req.tenant.id, req.user.id, req.body
    );
    res.status(201).json({ success: true, data: template });
  } catch (err) { next(err); }
}

async function updateTemplate(req, res, next) {
  try {
    const template = await templatesService.updateTemplate(
      req.db, req.tenant.id, req.params.id, req.body
    );
    res.json({ success: true, data: template });
  } catch (err) { next(err); }
}

async function deleteTemplate(req, res, next) {
  try {
    await templatesService.deleteTemplate(req.db, req.tenant.id, req.params.id);
    res.json({ success: true, message: 'Template deleted' });
  } catch (err) { next(err); }
}

module.exports = { listTemplates, getTemplate, createTemplate, updateTemplate, deleteTemplate };
