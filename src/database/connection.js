const knex = require('knex');
const knexfile = require('../../knexfile');
const config = require('../config');
const logger = require('../utils/logger');

const environment = config.NODE_ENV || 'development';
const connectionConfig = knexfile[environment];

if (!connectionConfig) {
  logger.error(`No knex configuration found for environment: ${environment}`);
  process.exit(1);
}

const db = knex(connectionConfig);

// Test the connection on import
db.raw('SELECT 1')
  .then(() => {
    logger.info(`Database connected [${environment}] → ${connectionConfig.connection.database}`);
  })
  .catch((err) => {
    logger.error('Database connection failed:', err.message);
  });

module.exports = db;
