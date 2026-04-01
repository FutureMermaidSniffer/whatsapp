const { z } = require('zod');

const createPlanSchema = {
  body: z.object({
    name: z.string().min(1, 'Plan name is required').max(100),
    description: z.string().optional(),
    is_free: z.boolean().optional(),
    is_active: z.boolean().optional(),
    sort_order: z.number().int().optional(),
    features: z
      .object({
        contacts: z.number().int().optional(),
        campaigns: z.number().int().optional(),
        template_bots: z.number().int().optional(),
        message_bots: z.number().int().optional(),
        ai_prompts: z.number().int().optional(),
        canned_replies: z.number().int().optional(),
        staff_members: z.number().int().optional(),
        conversations: z.number().int().optional(),
        bot_flows: z.number().int().optional(),
      })
      .optional(),
  }),
};

const updatePlanSchema = {
  body: z.object({
    name: z.string().min(1).max(100).optional(),
    description: z.string().optional(),
    is_free: z.boolean().optional(),
    is_active: z.boolean().optional(),
    sort_order: z.number().int().optional(),
    features: z
      .object({
        contacts: z.number().int().optional(),
        campaigns: z.number().int().optional(),
        template_bots: z.number().int().optional(),
        message_bots: z.number().int().optional(),
        ai_prompts: z.number().int().optional(),
        canned_replies: z.number().int().optional(),
        staff_members: z.number().int().optional(),
        conversations: z.number().int().optional(),
        bot_flows: z.number().int().optional(),
      })
      .optional(),
  }),
  params: z.object({
    id: z.string().uuid('Invalid plan ID'),
  }),
};

const assignSubscriptionSchema = {
  body: z.object({
    planId: z.string().uuid('Invalid plan ID'),
    status: z.enum(['active', 'trial', 'paused']).optional(),
    startsAt: z.string().datetime().optional(),
    endsAt: z.string().datetime().optional().nullable(),
    trialEndsAt: z.string().datetime().optional().nullable(),
    notes: z.string().optional(),
  }),
  params: z.object({
    tenantId: z.string().uuid('Invalid tenant ID'),
  }),
};

const updateSubscriptionSchema = {
  body: z.object({
    planId: z.string().uuid().optional(),
    status: z.enum(['active', 'trial', 'paused', 'expired', 'cancelled']).optional(),
    endsAt: z.string().datetime().optional().nullable(),
    trialEndsAt: z.string().datetime().optional().nullable(),
    notes: z.string().optional(),
  }),
  params: z.object({
    tenantId: z.string().uuid('Invalid tenant ID'),
  }),
};

module.exports = {
  createPlanSchema,
  updatePlanSchema,
  assignSubscriptionSchema,
  updateSubscriptionSchema,
};
