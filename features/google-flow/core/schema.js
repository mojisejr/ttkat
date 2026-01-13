/**
 * Google Flow: Core Schema & Constants
 *
 * Centralized data models and constants to prevent naming collisions
 * across Content Scripts in Chrome Extension environment.
 *
 * @author Claude (Oracle Framework)
 * @date 2026-01-13
 */

// ============================================================================
// STORAGE KEYS - SessionStorage/LocalStorage Keys
// ============================================================================

const STORAGE_KEYS = {
  IMAGE_UPLOAD: 'googleFlow_imageUploadState',
  VIDEO_UPLOAD: 'googleFlow_videoUploadState',
  BASE_UPLOAD: 'googleFlow_uploadState',
};

// ============================================================================
// DATA MODELS (for future use)
// ============================================================================

/**
 * Product data structure
 * @typedef {Object} Product
 * @property {string} name - Product name
 * @property {string} characterImageUrl - Character image URL
 * @property {string} productImageUrl - Product image URL
 * @property {string} prompt - Generation prompt
 */

/**
 * Automation state
 * @typedef {Object} AutomationState
 * @property {string} currentState - Current state machine state
 * @property {number} retryCount - Retry counter
 * @property {Object} uploadState - Upload tracking state
 */

/**
 * Flow result
 * @typedef {Object} FlowResult
 * @property {boolean} success - Whether the flow succeeded
 * @property {string} imageUrl - Generated image URL (if success)
 * @property {string} error - Error message (if failed)
 */

// ============================================================================
// EXPORT TO GLOBAL SCOPE (Content Script Environment)
// ============================================================================

if (typeof window !== 'undefined') {
  window.FlowSchema = {
    STORAGE_KEYS,
  };
  console.log('[FlowSchema] Schema loaded with STORAGE_KEYS:', STORAGE_KEYS);
}
