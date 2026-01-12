/**
 * Core: Main Entry Point
 *
 * Central export point for all core utilities
 * Import this file to get access to all core functionality
 *
 * @author Claude (Oracle Framework)
 * @date 2025-12-28
 *
 * Usage:
 *   import { createLogger, createStorage, createDOMUtils } from './core/index.js';
 *   import { STORAGE_KEYS, SELECTORS, DEFAULTS } from './core/index.js';
 */

// ============================================================================
// RE-EXPORTS FROM MODULES
// ============================================================================

// Factory functions
export { createLogger } from './logger.js';
export { createStorage } from './storage.js';
export { createDOMUtils } from './dom.js';

// Pure utility functions
export { sleep, generateId, generateShortId, waitForElement, delay } from './dom.js';

// Functional API (for service workers)
export {
  storageGet,
  storageSet,
  storageRemove,
  storageClear,
  storageGetAll
} from './storage.js';

// Constants (all)
export {
  STORAGE_KEYS,
  SELECTORS,
  FLOW_SELECTORS,
  TAB_NAMES,
  MESSAGE_TYPES,
  DEFAULTS,
  FLOW_STATES,
  UI_EVENTS,
  ERROR_CODES,
  CONTENT_TYPES,
  AI_MODELS,
  DEFAULT_AI_MODEL,
  CONSTANTS
} from './constants.js';

// ============================================================================
// CONVENIENCE EXPORTS (Pre-configured instances)
// ============================================================================

// Import factory functions
import { createLogger as _createLogger } from './logger.js';
import { createStorage as _createStorage } from './storage.js';
import { createDOMUtils as _createDOMUtils } from './dom.js';

// Create default instances with common configuration
export const logger = _createLogger('App');
export const storage = _createStorage('App', { logger });
export const dom = _createDOMUtils({ logger });

// ============================================================================
// NAMESPACE EXPORT (for backward compatibility)
// ============================================================================

export const Core = {
  // Factories
  createLogger,
  createStorage,
  createDOMUtils,

  // Pure functions
  sleep,
  generateId,
  generateShortId,
  waitForElement,
  delay,

  // Functional API
  storageGet,
  storageSet,
  storageRemove,
  storageClear,
  storageGetAll,

  // Constants
  STORAGE_KEYS,
  SELECTORS,
  FLOW_SELECTORS,
  TAB_NAMES,
  MESSAGE_TYPES,
  DEFAULTS,
  FLOW_STATES,
  UI_EVENTS,
  ERROR_CODES,
  CONTENT_TYPES,
  AI_MODELS,
  DEFAULT_AI_MODEL,
  CONSTANTS,

  // Pre-configured instances
  logger,
  storage,
  dom
};

// ============================================================================
// DEFAULT EXPORT (entire Core namespace)
// ============================================================================

export default Core;

// ============================================================================
// GLOBAL REGISTRATION (for service workers / non-module contexts)
// ============================================================================

if (typeof window !== 'undefined') {
  window.Core = Core;
}

if (typeof self !== 'undefined') {
  self.Core = Core;
}
