'use strict';
const { z } = require('zod');

const connectSchema = {
  body: z.object({
    channelToken: z.string().min(10, 'channelToken is required'),
  }),
};

const testMessageSchema = {
  body: z.object({
    phone: z.string().min(7, 'phone is required'),
  }),
};

module.exports = { connectSchema, testMessageSchema };
