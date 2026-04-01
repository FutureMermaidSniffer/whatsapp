/**
 * Standard paginated response helper.
 * 
 * @param {object} options
 * @param {Array} options.data - The result rows
 * @param {number} options.total - Total count of matching records
 * @param {number} options.page - Current page (1-based)
 * @param {number} options.limit - Items per page
 * @returns {object} Paginated response object
 */
function paginate({ data, total, page, limit }) {
  const totalPages = Math.ceil(total / limit);
  return {
    data,
    pagination: {
      total,
      page,
      limit,
      totalPages,
      hasMore: page < totalPages,
    },
  };
}

/**
 * Parse pagination query params with defaults.
 * 
 * @param {object} query - Express req.query
 * @returns {{ page: number, limit: number, offset: number }}
 */
function parsePagination(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 20));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}

module.exports = { paginate, parsePagination };
