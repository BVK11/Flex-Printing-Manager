'use strict';

function parsePagination(query = {}) {
  const page = Math.max(1, parseInt(query.page || '1', 10) || 1);
  const limit = Math.min(200, Math.max(1, parseInt(query.limit || '50', 10) || 50));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

function buildPaginatedResult(items, total, page, limit) {
  return {
    items,
    pagination: {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

module.exports = { parsePagination, buildPaginatedResult };
