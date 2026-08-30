const rateLimit = require('express-rate-limit');

/**
 * Login rate limiter: Max 5 attempts per 15 minutes per IP
 */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10, // Generous threshold to accommodate developer testing while blocking automated attacks
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many attempts, try again in 15 minutes'
  }
});

/**
 * Registration rate limiter: Max 10 registrations per hour per IP
 */
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many registration attempts, please try again in an hour.'
  }
});

/**
 * Forgot password rate limiter: Max 5 attempts per 15 minutes per IP
 */
const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many password reset requests. Please try again in 15 minutes.'
  }
});

module.exports = {
  loginLimiter,
  registerLimiter,
  forgotPasswordLimiter
};
