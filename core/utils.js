/**
 * Core: Generic Utility Functions
 *
 * Pure utility functions that are framework-agnostic
 * No DOM, no Chrome API - just pure JavaScript helpers
 *
 * @author Claude (Oracle Framework)
 * @date 2026-01-13
 */

// ============================================================================
// TIME & DELAY
// ============================================================================

/**
 * Sleep helper function
 * @param {number} ms - Milliseconds to sleep
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ============================================================================
// ID GENERATION
// ============================================================================

/**
 * Generate a unique ID
 * @returns {string} Unique identifier (timestamp + random)
 */
function generateId() {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Generate a short ID
 * @returns {string} Short identifier (6 chars)
 */
function generateShortId() {
  return Math.random().toString(36).substr(2, 6);
}

// ============================================================================
// RANDOM HELPERS
// ============================================================================

/**
 * Generate random integer between min and max (inclusive)
 * @param {number} min - Minimum value
 * @param {number} max - Maximum value
 * @returns {number}
 */
function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/**
 * Generate random float between min and max
 * @param {number} min - Minimum value
 * @param {number} max - Maximum value
 * @returns {number}
 */
function randomFloat(min, max) {
  return Math.random() * (max - min) + min;
}

// ============================================================================
// STRING HELPERS
// ============================================================================

/**
 * Truncate string with ellipsis
 * @param {string} str - String to truncate
 * @param {number} maxLength - Maximum length
 * @returns {string}
 */
function truncate(str, maxLength = 50) {
  if (!str || str.length <= maxLength) return str;
  return str.substring(0, maxLength) + '...';
}

// ============================================================================
// EXPORTS (Browser Environment)
// ============================================================================

if (typeof window !== 'undefined') {
  window.sleep = sleep;
  window.generateId = generateId;
  window.generateShortId = generateShortId;
  window.randomInt = randomInt;
  window.randomFloat = randomFloat;
  window.truncate = truncate;
}
