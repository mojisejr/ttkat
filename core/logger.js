/**
 * Core: Logger - Simple logging helper
 *
 * Functional style - No classes - No factory pattern
 * Just a simple helper function to avoid console clutter
 *
 * @author Claude (Oracle Framework)
 * @date 2025-12-31
 * @update 2025-12-31: Simplified to helper function (no duplicate declaration issues)
 */

// ============================================================================
// LOG HELPER FUNCTION
// ============================================================================

/**
 * Log message with context and level
 * @param {string} message - Log message
 * @param {string} context - Context name (e.g., 'FlowContentScript')
 * @param {string} level - Log level: 'debug', 'info', 'warn', 'error'
 * @param {*} data - Optional data to log
 */
function log(message, context, level = 'info', data) {
  const prefix = `[${context}]`;

  switch (level) {
    case 'debug':
      console.log(`${prefix} [DEBUG] ${message}`, data !== undefined ? data : '');
      break;
    case 'info':
      console.log(`${prefix} [INFO] ${message}`, data !== undefined ? data : '');
      break;
    case 'warn':
      console.warn(`${prefix} [WARN] ${message}`, data !== undefined ? data : '');
      break;
    case 'error':
      console.error(`${prefix} [ERROR] ${message}`, data !== undefined ? data : '');
      break;
    default:
      console.log(`${prefix} ${message}`, data !== undefined ? data : '');
  }
}

// ============================================================================
// EXPORTS
// ============================================================================

// ES6 module export
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { log };
}

// Browser / service worker global
if (typeof window !== 'undefined') {
  window.log = log;
}

if (typeof self !== 'undefined') {
  self.log = log;
}
