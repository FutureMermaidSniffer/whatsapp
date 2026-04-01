'use strict';

async function list(db, contactId) {
  return db('contact_notes as cn')
    .where('cn.contact_id', contactId)
    .select('cn.*', 'u.firstname', 'u.lastname', 'u.email as author_email')
    .leftJoin('users as u', 'cn.user_id', 'u.id')
    .orderBy('cn.created_at', 'desc');
}

async function create(db, contactId, userId, content) {
  const [row] = await db('contact_notes')
    .insert({ contact_id: contactId, user_id: userId, content })
    .returning('*');
  return row;
}

async function remove(db, id, contactId) {
  return db('contact_notes').where({ id, contact_id: contactId }).delete();
}

module.exports = { list, create, remove };
