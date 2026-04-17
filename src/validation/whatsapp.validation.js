'use strict';
const { z } = require('zod');

const connectSchema = {
  body: z.object({
    channelToken: z.string().min(10, 'channelToken is required'),
    label: z.string().max(100).optional(),
  }),
};

const updateAccountSchema = {
  params: z.object({ accountId: z.string().uuid() }),
  body: z.object({
    label: z.string().max(100),
  }),
};

const accountIdParamSchema = {
  params: z.object({ accountId: z.string().uuid() }),
};

const testMessageSchema = {
  params: z.object({ accountId: z.string().uuid() }),
  body: z.object({
    phone: z.string().min(7, 'phone is required'),
  }),
};

module.exports = { connectSchema, updateAccountSchema, accountIdParamSchema, testMessageSchema };
