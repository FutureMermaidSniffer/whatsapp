'use strict';

const contactsService = require('../services/contacts.service');

// ── Contacts ──────────────────────────────────────────────────────────────────

async function listContacts(req, res, next) {
  try {
    const result = await contactsService.listContacts(req.db, req.tenant.id, req.query);
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
}

async function getContact(req, res, next) {
  try {
    const contact = await contactsService.getContact(req.db, req.params.id, req.tenant.id);
    res.json({ success: true, data: contact });
  } catch (err) { next(err); }
}

async function createContact(req, res, next) {
  try {
    const contact = await contactsService.createContact(req.db, req.tenant.id, req.body);
    res.status(201).json({ success: true, data: contact });
  } catch (err) { next(err); }
}

async function updateContact(req, res, next) {
  try {
    const contact = await contactsService.updateContact(req.db, req.params.id, req.tenant.id, req.body);
    res.json({ success: true, data: contact });
  } catch (err) { next(err); }
}

async function deleteContact(req, res, next) {
  try {
    await contactsService.deleteContact(req.db, req.params.id, req.tenant.id);
    res.json({ success: true, message: 'Contact deleted' });
  } catch (err) { next(err); }
}

async function optOutContact(req, res, next) {
  try {
    const contact = await contactsService.optOutContact(req.db, req.params.id, req.tenant.id);
    res.json({ success: true, data: contact });
  } catch (err) { next(err); }
}

async function importContacts(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded' });
    }
    const result = await contactsService.importContacts(req.db, req.tenant.id, req.file.buffer);
    res.status(207).json({ success: true, data: result });
  } catch (err) { next(err); }
}

// ── Notes ─────────────────────────────────────────────────────────────────────

async function listNotes(req, res, next) {
  try {
    const notes = await contactsService.listNotes(req.db, req.params.id, req.tenant.id);
    res.json({ success: true, data: notes });
  } catch (err) { next(err); }
}

async function createNote(req, res, next) {
  try {
    const note = await contactsService.createNote(req.db, req.params.id, req.tenant.id, req.user.id, req.body.content);
    res.status(201).json({ success: true, data: note });
  } catch (err) { next(err); }
}

async function deleteNote(req, res, next) {
  try {
    await contactsService.deleteNote(req.db, req.params.id, req.params.noteId, req.tenant.id);
    res.json({ success: true, message: 'Note deleted' });
  } catch (err) { next(err); }
}

// ── Groups ────────────────────────────────────────────────────────────────────

async function listGroups(req, res, next) {
  try {
    const groups = await contactsService.listGroups(req.db, req.tenant.id);
    res.json({ success: true, data: groups });
  } catch (err) { next(err); }
}

async function getGroup(req, res, next) {
  try {
    const group = await contactsService.getGroup(req.db, req.params.id, req.tenant.id);
    res.json({ success: true, data: group });
  } catch (err) { next(err); }
}

async function createGroup(req, res, next) {
  try {
    const group = await contactsService.createGroup(req.db, req.tenant.id, req.body);
    res.status(201).json({ success: true, data: group });
  } catch (err) { next(err); }
}

async function updateGroup(req, res, next) {
  try {
    const group = await contactsService.updateGroup(req.db, req.params.id, req.tenant.id, req.body);
    res.json({ success: true, data: group });
  } catch (err) { next(err); }
}

async function deleteGroup(req, res, next) {
  try {
    await contactsService.deleteGroup(req.db, req.params.id, req.tenant.id);
    res.json({ success: true, message: 'Group deleted' });
  } catch (err) { next(err); }
}

async function addGroupMember(req, res, next) {
  try {
    await contactsService.addGroupMember(req.db, req.params.id, req.tenant.id, req.body.contact_id);
    res.status(201).json({ success: true, message: 'Member added' });
  } catch (err) { next(err); }
}

async function removeGroupMember(req, res, next) {
  try {
    await contactsService.removeGroupMember(req.db, req.params.id, req.tenant.id, req.params.contactId);
    res.json({ success: true, message: 'Member removed' });
  } catch (err) { next(err); }
}

async function listGroupMembers(req, res, next) {
  try {
    const members = await contactsService.listGroupMembers(req.db, req.params.id, req.tenant.id);
    res.json({ success: true, data: members });
  } catch (err) { next(err); }
}

// ── Sources ───────────────────────────────────────────────────────────────────

async function listSources(req, res, next) {
  try {
    const sources = await contactsService.listSources(req.db, req.tenant.id);
    res.json({ success: true, data: sources });
  } catch (err) { next(err); }
}

async function createSource(req, res, next) {
  try {
    const source = await contactsService.createSource(req.db, req.tenant.id, req.body);
    res.status(201).json({ success: true, data: source });
  } catch (err) { next(err); }
}

async function updateSource(req, res, next) {
  try {
    const source = await contactsService.updateSource(req.db, req.params.id, req.tenant.id, req.body);
    res.json({ success: true, data: source });
  } catch (err) { next(err); }
}

async function deleteSource(req, res, next) {
  try {
    await contactsService.deleteSource(req.db, req.params.id, req.tenant.id);
    res.json({ success: true, message: 'Source deleted' });
  } catch (err) { next(err); }
}

// ── Statuses ──────────────────────────────────────────────────────────────────

async function listStatuses(req, res, next) {
  try {
    const statuses = await contactsService.listStatuses(req.db, req.tenant.id);
    res.json({ success: true, data: statuses });
  } catch (err) { next(err); }
}

async function createStatus(req, res, next) {
  try {
    const status = await contactsService.createStatus(req.db, req.tenant.id, req.body);
    res.status(201).json({ success: true, data: status });
  } catch (err) { next(err); }
}

async function updateStatus(req, res, next) {
  try {
    const status = await contactsService.updateStatus(req.db, req.params.id, req.tenant.id, req.body);
    res.json({ success: true, data: status });
  } catch (err) { next(err); }
}

async function deleteStatus(req, res, next) {
  try {
    await contactsService.deleteStatus(req.db, req.params.id, req.tenant.id);
    res.json({ success: true, message: 'Status deleted' });
  } catch (err) { next(err); }
}

module.exports = {
  listContacts, getContact, createContact, updateContact, deleteContact, optOutContact, importContacts,
  listNotes, createNote, deleteNote,
  listGroups, getGroup, createGroup, updateGroup, deleteGroup, addGroupMember, removeGroupMember, listGroupMembers,
  listSources, createSource, updateSource, deleteSource,
  listStatuses, createStatus, updateStatus, deleteStatus,
};
