'use strict';

const { PRD_MESSAGES } = require('../config/constants');
const env = require('../config/env');

function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: `Route ${req.method} ${req.originalUrl} not found.`,
    },
  });
}

function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_SERVER_ERROR';
  let message = err.message || 'An unexpected error occurred.';
  let details = err.details || null;

  // Mongoose duplicate key error
  if (err.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_KEY';
    const fields = Object.keys(err.keyValue || {});
    message = fields.length
      ? `A record with the same ${fields.join(', ')} already exists.`
      : 'Duplicate record already exists.';
    details = err.keyValue;
  }

  // Mongoose CastError (invalid ObjectId)
  if (err.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_ID';
    message = `Invalid value for field "${err.path}".`;
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = Object.values(err.errors || {})[0]?.message || message;
    details = Object.values(err.errors || {}).map((e) => ({
      path: e.path,
      message: e.message,
    }));
  }

  // Handle negative dimension / price phrasing consistency
  if (message.includes('width') && message.includes('length') && statusCode === 400 && !code) {
    message = PRD_MESSAGES.INVALID_DIMENSIONS;
  }

  if (statusCode >= 500 && env.NODE_ENV !== 'test') {
    console.error('[ERROR]', err);
  }

  const response = {
    success: false,
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
  };

  if (env.NODE_ENV === 'development' && statusCode >= 500) {
    response.error.stack = err.stack;
  }

  return res.status(statusCode).json(response);
}

module.exports = { notFoundHandler, errorHandler };
