const { z } = require('zod');

/**
 * Express middleware factory for Zod schema validation.
 * Validates req.body, req.query, and/or req.params against provided schemas.
 *
 * @param {object} schemas - { body?: ZodSchema, query?: ZodSchema, params?: ZodSchema }
 * @returns {Function} Express middleware
 */
function validate(schemas) {
  return (req, res, next) => {
    try {
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query);
      }
      if (schemas.params) {
        req.params = schemas.params.parse(req.params);
      }
      next();
    } catch (err) {
      if (err instanceof z.ZodError) {
        const details = err.issues.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        }));
        return res.status(400).json({
          error: {
            message: 'Validation failed',
            statusCode: 400,
            details,
          },
        });
      }
      next(err);
    }
  };
}

module.exports = validate;
