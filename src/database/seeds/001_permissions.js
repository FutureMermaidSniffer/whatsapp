/**
 * Seed all permission keys.
 * These represent all granular actions in the system.
 * Grouped by feature area.
 *
 * @param { import("knex").Knex } knex
 */
exports.seed = async function (knex) {
  // Clear existing permissions
  await knex('role_permissions').del();
  await knex('permissions').del();

  const permissions = [
    // Contacts
    { key: 'contacts.view', group_name: 'Contacts', description: 'View contacts list and details' },
    { key: 'contacts.create', group_name: 'Contacts', description: 'Create new contacts' },
    { key: 'contacts.update', group_name: 'Contacts', description: 'Edit contact information' },
    { key: 'contacts.delete', group_name: 'Contacts', description: 'Delete contacts' },
    { key: 'contacts.import', group_name: 'Contacts', description: 'Import contacts from file' },
    { key: 'contacts.export', group_name: 'Contacts', description: 'Export contacts to file' },

    // Groups
    { key: 'groups.view', group_name: 'Groups', description: 'View contact groups' },
    { key: 'groups.create', group_name: 'Groups', description: 'Create contact groups' },
    { key: 'groups.update', group_name: 'Groups', description: 'Edit contact groups' },
    { key: 'groups.delete', group_name: 'Groups', description: 'Delete contact groups' },

    // Conversations / Live Chat
    { key: 'conversations.view', group_name: 'Conversations', description: 'View conversations' },
    { key: 'conversations.reply', group_name: 'Conversations', description: 'Send messages in conversations' },
    { key: 'conversations.assign', group_name: 'Conversations', description: 'Assign conversations to agents' },
    { key: 'conversations.close', group_name: 'Conversations', description: 'Close or resolve conversations' },

    // Campaigns
    { key: 'campaigns.view', group_name: 'Campaigns', description: 'View campaigns' },
    { key: 'campaigns.create', group_name: 'Campaigns', description: 'Create campaigns' },
    { key: 'campaigns.update', group_name: 'Campaigns', description: 'Edit campaigns' },
    { key: 'campaigns.delete', group_name: 'Campaigns', description: 'Delete campaigns' },
    { key: 'campaigns.send', group_name: 'Campaigns', description: 'Start/send campaigns' },

    // Templates
    { key: 'templates.view', group_name: 'Templates', description: 'View WhatsApp templates' },
    { key: 'templates.sync', group_name: 'Templates', description: 'Sync templates from WhatsApp' },
    { key: 'templates.create', group_name: 'Templates', description: 'Create new templates' },

    // Bots
    { key: 'bots.view', group_name: 'Bots', description: 'View bots' },
    { key: 'bots.create', group_name: 'Bots', description: 'Create bots' },
    { key: 'bots.update', group_name: 'Bots', description: 'Edit bots' },
    { key: 'bots.delete', group_name: 'Bots', description: 'Delete bots' },

    // AI Prompts
    { key: 'ai.view', group_name: 'AI', description: 'View AI prompts' },
    { key: 'ai.create', group_name: 'AI', description: 'Create AI prompts' },
    { key: 'ai.update', group_name: 'AI', description: 'Edit AI prompts' },
    { key: 'ai.delete', group_name: 'AI', description: 'Delete AI prompts' },

    // Canned Replies
    { key: 'canned_replies.view', group_name: 'Canned Replies', description: 'View canned replies' },
    { key: 'canned_replies.create', group_name: 'Canned Replies', description: 'Create canned replies' },
    { key: 'canned_replies.update', group_name: 'Canned Replies', description: 'Edit canned replies' },
    { key: 'canned_replies.delete', group_name: 'Canned Replies', description: 'Delete canned replies' },

    // WhatsApp Settings
    { key: 'whatsapp.connect', group_name: 'WhatsApp', description: 'Connect/disconnect WhatsApp account' },
    { key: 'whatsapp.configure', group_name: 'WhatsApp', description: 'Configure WhatsApp settings' },

    // Team / Staff
    { key: 'staff.view', group_name: 'Team', description: 'View team members' },
    { key: 'staff.invite', group_name: 'Team', description: 'Invite new team members' },
    { key: 'staff.update', group_name: 'Team', description: 'Edit team member roles' },
    { key: 'staff.remove', group_name: 'Team', description: 'Remove team members' },

    // Roles
    { key: 'roles.view', group_name: 'Roles', description: 'View roles' },
    { key: 'roles.create', group_name: 'Roles', description: 'Create roles' },
    { key: 'roles.update', group_name: 'Roles', description: 'Edit roles and permissions' },
    { key: 'roles.delete', group_name: 'Roles', description: 'Delete roles' },

    // Settings
    { key: 'settings.view', group_name: 'Settings', description: 'View tenant settings' },
    { key: 'settings.update', group_name: 'Settings', description: 'Update tenant settings' },

    // API Tokens
    { key: 'api_tokens.view', group_name: 'API', description: 'View API tokens' },
    { key: 'api_tokens.create', group_name: 'API', description: 'Create API tokens' },
    { key: 'api_tokens.revoke', group_name: 'API', description: 'Revoke API tokens' },
  ];

  await knex('permissions').insert(permissions);
};
