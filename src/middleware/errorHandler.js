const logger = require('../utils/logger');
const { AppError } = require('../utils/AppError');

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  // Log the error
  if (err.isOperational) {
    logger.warn(`${err.statusCode} - ${err.message}`, {
      path: req.path,
      method: req.method,
    });
  } else {
    logger.error('Unhandled error:', {
      message: err.message,
      stack: err.stack,
      path: req.path,
      method: req.method,
    });
  }

  // If it's a known operational error, send structured response
  if (err instanceof AppError) {
    const response = {
      error: {
        message: err.message,
        statusCode: err.statusCode,
      },
    };
    if (err.details) {
      response.error.details = err.details;
    }
    return res.status(err.statusCode).json(response);
  }

  // Zod validation errors (thrown by validate middleware)
  if (err.name === 'ZodError') {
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

  // Unknown / unhandled error
  const statusCode = err.statusCode || 500;
  const message =
    process.env.NODE_ENV === 'production'
      ? 'Internal server error'
      : err.message || 'Internal server error';

  return res.status(statusCode).json({
    error: {
      message,
      statusCode,
    },
  });
}

module.exports = errorHandler;
