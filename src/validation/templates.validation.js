'use strict';

const { z } = require('zod');

// Variable schema: [{index: 1, name: 'first_name', example: 'John'}]
const variableSchema = z.object({
  index: z.number().int().positive(),
  name: z.string().min(1).max(50),
  example: z.string().max(200).optional(),
});

// Header schema: {type: 'text'|'image'|'video', content: '...'}
const headerSchema = z.object({
  type: z.enum(['text', 'image', 'video']),
  content: z.string().max(1000),
});

const createTemplateSchema = {
  body: z.object({
    name: z.string().min(1).max(255),
    category: z.enum(['marketing', 'utility', 'authentication', 'other']).default('marketing'),
    language: z.string().min(2).max(10).default('en'),
    body: z.string().min(1).max(4096),
    variables: z.array(variableSchema).default([]),
    header: headerSchema.optional().nullable(),
    footer: z.string().max(500).optional().nullable(),
    status: z.enum(['active', 'inactive']).default('active'),
  }),
};

const updateTemplateSchema = {
  params: z.object({ id: z.string().uuid() }),
  body: z.object({
    name: z.string().min(1).max(255).optional(),
    category: z.enum(['marketing', 'utility', 'authentication', 'other']).optional(),
    language: z.string().min(2).max(10).optional(),
    body: z.string().min(1).max(4096).optional(),
    variables: z.array(variableSchema).optional(),
    header: headerSchema.optional().nullable(),
    footer: z.string().max(500).optional().nullable(),
    status: z.enum(['active', 'inactive']).optional(),
  }).refine((d) => Object.keys(d).length > 0, { message: 'At least one field must be provided' }),
};

const templateIdSchema = {
  params: z.object({ id: z.string().uuid() }),
};

module.exports = { createTemplateSchema, updateTemplateSchema, templateIdSchema };
