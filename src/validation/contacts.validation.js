'use strict';
const { z } = require('zod');

const createContactSchema = {
  body: z.object({
    phone: z.string().min(1, 'Phone is required').max(30),
    email: z.string().email().optional().or(z.literal('')),
    firstname: z.string().max(100).optional(),
    lastname: z.string().max(100).optional(),
    type: z.enum(['lead', 'customer']).optional(),
    source_id: z.string().uuid().optional().nullable(),
    status_id: z.string().uuid().optional().nullable(),
    country: z.string().max(100).optional(),
    avatar_url: z.string().url().optional().nullable(),
    custom_fields: z.record(z.unknown()).optional(),
    opted_in: z.boolean().optional(),
    dnd: z.boolean().optional(),
  }),
};

const updateContactSchema = {
  body: z.object({
    phone: z.string().min(1).max(30).optional(),
    email: z.string().email().optional().or(z.literal('')),
    firstname: z.string().max(100).optional(),
    lastname: z.string().max(100).optional(),
    type: z.enum(['lead', 'customer']).optional(),
    source_id: z.string().uuid().optional().nullable(),
    status_id: z.string().uuid().optional().nullable(),
    country: z.string().max(100).optional(),
    avatar_url: z.string().url().optional().nullable(),
    custom_fields: z.record(z.unknown()).optional(),
    opted_in: z.boolean().optional(),
    dnd: z.boolean().optional(),
  }),
};

const createGroupSchema = {
  body: z.object({
    name: z.string().min(1).max(100),
    description: z.string().max(500).optional(),
    color: z.string().max(20).optional(),
  }),
};

const updateGroupSchema = {
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    description: z.string().max(500).optional(),
    color: z.string().max(20).optional(),
  }),
};

const addMemberSchema = {
  body: z.object({
    contact_id: z.string().uuid('contact_id must be a valid UUID'),
  }),
};

const createSourceSchema = {
  body: z.object({
    name: z.string().min(1).max(100),
    description: z.string().max(500).optional(),
  }),
};

const updateSourceSchema = {
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    description: z.string().max(500).optional(),
  }),
};

const createStatusSchema = {
  body: z.object({
    name: z.string().min(1).max(100),
    color: z.string().max(20).optional(),
    sort_order: z.number().int().min(0).optional(),
  }),
};

const updateStatusSchema = {
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    color: z.string().max(20).optional(),
    sort_order: z.number().int().min(0).optional(),
  }),
};

const createNoteSchema = {
  body: z.object({
    content: z.string().min(1).max(5000),
  }),
};

module.exports = {
  createContactSchema,
  updateContactSchema,
  createGroupSchema,
  updateGroupSchema,
  addMemberSchema,
  createSourceSchema,
  updateSourceSchema,
  createStatusSchema,
  updateStatusSchema,
  createNoteSchema,
};
