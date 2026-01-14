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
// STATE HELPERS - Shared Session State Management
// ============================================================================

/**
 * Get current upload progress from session storage
 * @returns {Object} Upload state { character, product }
 */
function getUploadedImages() {
  try {
    const stored = sessionStorage.getItem(STORAGE_KEYS.IMAGE_UPLOAD);
    if (stored) return JSON.parse(stored);
  } catch (error) {
    if (typeof log === 'function') log('Failed to parse upload state', 'FlowSchema', 'warn');
  }
  return { character: false, product: false };
}

/**
 * Set current upload progress to session storage
 * @param {Object} state - Upload state to save
 */
function setUploadedImages(state) {
  try {
    sessionStorage.setItem(STORAGE_KEYS.IMAGE_UPLOAD, JSON.stringify(state));
  } catch (error) {
    if (typeof log === 'function') log('Failed to save upload state', 'FlowSchema', 'warn');
  }
}

/**
 * Clear upload progress from session storage
 */
function clearUploadState() {
  try {
    sessionStorage.removeItem(STORAGE_KEYS.IMAGE_UPLOAD);
  } catch (error) {
    if (typeof log === 'function') log('Failed to clear upload state', 'FlowSchema', 'warn');
  }
}

// ============================================================================
// EXPORT TO GLOBAL SCOPE (Content Script Environment)
// ============================================================================

if (typeof window !== 'undefined') {
  window.FlowSchema = {
    STORAGE_KEYS,
    getUploadedImages,
    setUploadedImages,
    clearUploadState
  };
  console.log('[FlowSchema] Schema loaded (Keys + State Helpers)');
}
