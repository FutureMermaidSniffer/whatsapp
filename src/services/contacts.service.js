'use strict';

const { parse } = require('csv-parse/sync');
const contactsData = require('../data/contacts.data');
const contactGroupsData = require('../data/contactGroups.data');
const contactSourcesData = require('../data/contactSources.data');
const contactStatusesData = require('../data/contactStatuses.data');
const contactNotesData = require('../data/contactNotes.data');
const { checkLimit } = require('../middleware/checkPlanLimit');
const { NotFoundError, ConflictError, PlanLimitError, ValidationError } = require('../utils/AppError');

// ── Contacts ─────────────────────────────────────────────────────────────────

async function listContacts(db, tenantId, queryParams) {
  const page = Math.max(1, parseInt(queryParams.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(queryParams.limit) || 20));
  const opts = {
    page, limit,
    search: queryParams.search || null,
    type: queryParams.type || null,
    groupId: queryParams.group_id || null,
    sourceId: queryParams.source_id || null,
    statusId: queryParams.status_id || null,
    optedIn: queryParams.opted_in !== undefined ? queryParams.opted_in === 'true' : undefined,
    dnd: queryParams.dnd !== undefined ? queryParams.dnd === 'true' : undefined,
  };
  return contactsData.list(db, tenantId, opts);
}

async function getContact(db, id, tenantId) {
  const contact = await contactsData.findById(db, id, tenantId);
  if (!contact) throw new NotFoundError('Contact');
  return contact;
}

async function createContact(db, tenantId, data) {
  const duplicate = await contactsData.findByPhone(db, data.phone, tenantId);
  if (duplicate) throw new ConflictError('A contact with this phone number already exists');
  return contactsData.create(db, tenantId, data);
}

async function updateContact(db, id, tenantId, data) {
  const existing = await contactsData.findById(db, id, tenantId);
  if (!existing) throw new NotFoundError('Contact');

  if (data.phone && data.phone !== existing.phone) {
    const dup = await contactsData.findByPhone(db, data.phone, tenantId);
    if (dup && dup.id !== id) throw new ConflictError('A contact with this phone number already exists');
  }

  const updated = await contactsData.update(db, id, tenantId, data);
  return updated;
}

async function deleteContact(db, id, tenantId) {
  const existing = await contactsData.findById(db, id, tenantId);
  if (!existing) throw new NotFoundError('Contact');
  await contactsData.remove(db, id, tenantId);
}

async function optOutContact(db, id, tenantId) {
  const existing = await contactsData.findById(db, id, tenantId);
  if (!existing) throw new NotFoundError('Contact');
  return contactsData.optOut(db, id, tenantId);
}

async function importContacts(db, tenantId, fileBuffer) {
  let records;
  try {
    records = parse(fileBuffer, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
    });
  } catch (err) {
    throw new ValidationError(`CSV parse error: ${err.message}`);
  }

  if (!records.length) throw new ValidationError('CSV file is empty');
  if (!records[0].phone) throw new ValidationError('CSV must have a "phone" column');

  // Check plan limit before importing
  const currentCount = await contactsData.countByTenant(db, tenantId);
  const limitCheck = await checkLimit(db, tenantId, 'contacts');
  if (limitCheck.limit !== -1 && limitCheck.limit !== undefined && currentCount + records.length > limitCheck.limit) {
    throw new PlanLimitError('contacts', currentCount, limitCheck.limit);
  }

  return contactsData.bulkUpsert(db, tenantId, records);
}

// ── Contact Notes ─────────────────────────────────────────────────────────────

async function listNotes(db, contactId, tenantId) {
  const contact = await contactsData.findById(db, contactId, tenantId);
  if (!contact) throw new NotFoundError('Contact');
  return contactNotesData.list(db, contactId);
}

async function createNote(db, contactId, tenantId, userId, content) {
  const contact = await contactsData.findById(db, contactId, tenantId);
  if (!contact) throw new NotFoundError('Contact');
  return contactNotesData.create(db, contactId, userId, content);
}

async function deleteNote(db, contactId, noteId, tenantId) {
  const contact = await contactsData.findById(db, contactId, tenantId);
  if (!contact) throw new NotFoundError('Contact');
  const deleted = await contactNotesData.remove(db, noteId, contactId);
  if (!deleted) throw new NotFoundError('Note');
}

// ── Groups ────────────────────────────────────────────────────────────────────

async function listGroups(db, tenantId) {
  return contactGroupsData.list(db, tenantId);
}

async function getGroup(db, id, tenantId) {
  const group = await contactGroupsData.findById(db, id, tenantId);
  if (!group) throw new NotFoundError('Group');
  return group;
}

async function createGroup(db, tenantId, data) {
  const exists = await contactGroupsData.nameExists(db, tenantId, data.name);
  if (exists) throw new ConflictError('A group with this name already exists');
  return contactGroupsData.create(db, tenantId, data);
}

async function updateGroup(db, id, tenantId, data) {
  const existing = await contactGroupsData.findById(db, id, tenantId);
  if (!existing) throw new NotFoundError('Group');
  if (data.name && data.name !== existing.name) {
    const dup = await contactGroupsData.nameExists(db, tenantId, data.name, id);
    if (dup) throw new ConflictError('A group with this name already exists');
  }
  return contactGroupsData.update(db, id, tenantId, data);
}

async function deleteGroup(db, id, tenantId) {
  const existing = await contactGroupsData.findById(db, id, tenantId);
  if (!existing) throw new NotFoundError('Group');
  await contactGroupsData.remove(db, id, tenantId);
}

async function addGroupMember(db, groupId, tenantId, contactId) {
  const group = await contactGroupsData.findById(db, groupId, tenantId);
  if (!group) throw new NotFoundError('Group');
  const contact = await contactsData.findById(db, contactId, tenantId);
  if (!contact) throw new NotFoundError('Contact');
  await contactGroupsData.addMember(db, groupId, contactId);
}

async function removeGroupMember(db, groupId, tenantId, contactId) {
  const group = await contactGroupsData.findById(db, groupId, tenantId);
  if (!group) throw new NotFoundError('Group');
  await contactGroupsData.removeMember(db, groupId, contactId);
}

async function listGroupMembers(db, groupId, tenantId) {
  const group = await contactGroupsData.findById(db, groupId, tenantId);
  if (!group) throw new NotFoundError('Group');
  return contactGroupsData.getMembers(db, groupId, tenantId);
}

// ── Sources ───────────────────────────────────────────────────────────────────

async function listSources(db, tenantId) {
  return contactSourcesData.list(db, tenantId);
}

async function createSource(db, tenantId, data) {
  const exists = await contactSourcesData.nameExists(db, tenantId, data.name);
  if (exists) throw new ConflictError('A source with this name already exists');
  return contactSourcesData.create(db, tenantId, data);
}

async function updateSource(db, id, tenantId, data) {
  const existing = await contactSourcesData.findById(db, id, tenantId);
  if (!existing) throw new NotFoundError('Source');
  if (data.name && data.name !== existing.name) {
    const dup = await contactSourcesData.nameExists(db, tenantId, data.name, id);
    if (dup) throw new ConflictError('A source with this name already exists');
  }
  return contactSourcesData.update(db, id, tenantId, data);
}

async function deleteSource(db, id, tenantId) {
  const existing = await contactSourcesData.findById(db, id, tenantId);
  if (!existing) throw new NotFoundError('Source');
  await contactSourcesData.remove(db, id, tenantId);
}

// ── Statuses ──────────────────────────────────────────────────────────────────

async function listStatuses(db, tenantId) {
  return contactStatusesData.list(db, tenantId);
}

async function createStatus(db, tenantId, data) {
  const exists = await contactStatusesData.nameExists(db, tenantId, data.name);
  if (exists) throw new ConflictError('A status with this name already exists');
  return contactStatusesData.create(db, tenantId, data);
}

async function updateStatus(db, id, tenantId, data) {
  const existing = await contactStatusesData.findById(db, id, tenantId);
  if (!existing) throw new NotFoundError('Status');
  if (data.name && data.name !== existing.name) {
    const dup = await contactStatusesData.nameExists(db, tenantId, data.name, id);
    if (dup) throw new ConflictError('A status with this name already exists');
  }
  return contactStatusesData.update(db, id, tenantId, data);
}

async function deleteStatus(db, id, tenantId) {
  const existing = await contactStatusesData.findById(db, id, tenantId);
  if (!existing) throw new NotFoundError('Status');
  await contactStatusesData.remove(db, id, tenantId);
}

module.exports = {
  // contacts
  listContacts, getContact, createContact, updateContact, deleteContact, optOutContact, importContacts,
  // notes
  listNotes, createNote, deleteNote,
  // groups
  listGroups, getGroup, createGroup, updateGroup, deleteGroup, addGroupMember, removeGroupMember, listGroupMembers,
  // sources
  listSources, createSource, updateSource, deleteSource,
  // statuses
  listStatuses, createStatus, updateStatus, deleteStatus,
};
