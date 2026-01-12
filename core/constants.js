/**
 * Core: Constants
 *
 * Centralized constants for TikTok Shop Automation
 * Single source of truth for all constant values
 *
 * @author Claude (Oracle Framework)
 * @date 2025-12-28
 */

// ============================================================================
// STORAGE KEYS
// ============================================================================

export const STORAGE_KEYS = {
  PRODUCTS: 'products',
  METADATA: 'metadata',
  SETTINGS: 'settings',
  FLOW_URLS: 'flowUrls',
  VIDEOS: 'videos',
  POSTS: 'posts',
  FLOW_AUTOMATION: 'flowAutomation',
  STOP_FLOW: 'stopFlowAutomation',
  GLOBAL_CHARACTER: 'globalCharacter'
};

// ============================================================================
// DOM SELECTORS (TikTok Studio)
// ============================================================================

export const SELECTORS = {
  // Modal
  MODAL: '[role="dialog"][title*="Add product links"]',

  // Table
  TABLE: '.product-table',
  ROW: '.product-tb-row',

  // Tabs
  TAB_MY_SHOP: '.TUXTabBar-item:nth-child(1)',
  TAB_SHOWCASE: '.TUXTabBar-item:nth-child(2)',

  // Pagination
  NEXT_BUTTON: '.tiktok-pagination-item-right-arrow',
  PAGINATION_ACTIVE: '.tiktok-pagination-item-is-active',

  // Product elements
  PRODUCT_NAME: '.product-name',
  PRODUCT_IMAGE: 'img.product-image',
  PRODUCT_STATUS: '.product-status'
};

// ============================================================================
// DOM SELECTORS (Google Flow)
// ============================================================================

export const FLOW_SELECTORS = {
  NEW_PROJECT: 'button[new-project]',
  IMAGE_UPLOAD: 'input[type="file"]',
  PROMPT_TEXTAREA: 'textarea[prompt]',
  GENERATE_BUTTON: 'button[generate]',
  RESULT_IMAGE: 'img[result]'
};

// ============================================================================
// TAB NAMES
// ============================================================================

export const TAB_NAMES = {
  MY_SHOP: 'my-shop',
  SHOWCASE: 'showcase',
  PRODUCTS: 'products',
  CHARACTER: 'character',
  FLOW: 'flow'
};

// ============================================================================
// MESSAGE TYPES (Chrome Extension Communication)
// ============================================================================

export const MESSAGE_TYPES = {
  PULL_PRODUCTS: 'PULL_PRODUCTS',
  CHECK_MODAL_STATE: 'CHECK_MODAL_STATE',
  MODAL_DETECTED: 'MODAL_DETECTED',
  CONTENT_SCRIPT_READY: 'CONTENT_SCRIPT_READY',

  // Flow automation messages
  START_FLOW_AUTOMATION: 'START_FLOW_AUTOMATION',
  STOP_FLOW_AUTOMATION: 'STOP_FLOW_AUTOMATION',
  FLOW_PROJECT_CREATED: 'FLOW_PROJECT_CREATED',
  FLOW_PROJECT_ERROR: 'FLOW_PROJECT_ERROR',
  FLOW_PROJECT_COMPLETED: 'FLOW_PROJECT_COMPLETED',
  GET_FLOW_STATE: 'GET_FLOW_STATE'
};

// ============================================================================
// DEFAULT VALUES
// ============================================================================

export const DEFAULTS = {
  // Scraping
  SCRAPING_DELAY: 1000,
  PAGE_LOAD_WAIT: 2000,
  MAX_RETRIES: 3,

  // UI
  ANIMATION_DURATION: 300,
  DEBOUNCE_DELAY: 500,

  // Human behavior
  MIN_DELAY: 200,
  MAX_DELAY: 800,
  THINKING_MIN: 1000,
  THINKING_MAX: 3000,

  // Timeouts
  ELEMENT_WAIT_TIMEOUT: 5000,
  FLOW_GENERATION_TIMEOUT: 60000
};

// ============================================================================
// FLOW STATES (State Machine)
// ============================================================================

export const FLOW_STATES = {
  IDLE: 'IDLE',
  START: 'START',
  FILL_IMAGES: 'FILL_IMAGES',
  FILL_PROMPT: 'FILL_PROMPT',
  GENERATE: 'GENERATE',
  WAIT_RESULT: 'WAIT_RESULT',
  COMPLETED: 'COMPLETED',
  ERROR: 'ERROR'
};

// ============================================================================
// UI EVENTS
// ============================================================================

export const UI_EVENTS = {
  // Tab events
  TAB_SWITCH: 'tab:switch',

  // Product events
  PRODUCT_SELECT: 'product:select',
  PRODUCT_DESELECT: 'product:deselect',
  PRODUCT_DELETE: 'product:delete',

  // Character events
  CHARACTER_SELECT: 'character:select',
  CHARACTER_REMOVE: 'character:remove',

  // Flow events
  FLOW_START: 'flow:start',
  FLOW_STOP: 'flow:stop',
  FLOW_PROGRESS: 'flow:progress'
};

// ============================================================================
// ERROR CODES
// ============================================================================

export const ERROR_CODES = {
  // General
  UNKNOWN: 'UNKNOWN',
  NOT_FOUND: 'NOT_FOUND',
  ALREADY_EXISTS: 'ALREADY_EXISTS',
  INVALID_INPUT: 'INVALID_INPUT',

  // Storage
  STORAGE_ERROR: 'STORAGE_ERROR',
  STORAGE_QUOTA_EXCEEDED: 'STORAGE_QUOTA_EXCEEDED',

  // Network
  NETWORK_ERROR: 'NETWORK_ERROR',
  TIMEOUT: 'TIMEOUT',

  // Feature specific
  SCRAPER_ERROR: 'SCRAPER_ERROR',
  MODAL_NOT_FOUND: 'MODAL_NOT_FOUND',
  FLOW_AUTOMATION_ERROR: 'FLOW_AUTOMATION_ERROR'
};

// ============================================================================
// CONTENT TYPES
// ============================================================================

export const CONTENT_TYPES = {
  // Image
  IMAGE_PNG: 'image/png',
  IMAGE_JPEG: 'image/jpeg',
  IMAGE_GIF: 'image/gif',
  IMAGE_WEBP: 'image/webp',

  // Video
  VIDEO_MP4: 'video/mp4',
  VIDEO_WEBM: 'video/webm'
};

// ============================================================================
// AI MODELS
// ============================================================================

export const AI_MODELS = {
  GPT_4O: 'gpt-4o',
  GPT_4O_MINI: 'gpt-4o-mini',
  GPT_4_TURBO: 'gpt-4-turbo',
  GPT_3_5_TURBO: 'gpt-3.5-turbo'
};

export const DEFAULT_AI_MODEL = AI_MODELS.GPT_4O_MINI;

// ============================================================================
// EXPORT (Single object for easy destructuring)
// ============================================================================

export const CONSTANTS = {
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
  DEFAULT_AI_MODEL
};

// ============================================================================
// GLOBAL EXPORT (for backward compatibility)
// ============================================================================

if (typeof window !== 'undefined') {
  // Storage keys
  if (typeof window.STORAGE_KEYS === 'undefined') {
    window.STORAGE_KEYS = STORAGE_KEYS;
  }

  // Constants
  if (typeof window.CONSTANTS === 'undefined') {
    window.CONSTANTS = CONSTANTS;
  }
}

if (typeof self !== 'undefined') {
  if (typeof self.STORAGE_KEYS === 'undefined') {
    self.STORAGE_KEYS = STORAGE_KEYS;
  }

  if (typeof self.CONSTANTS === 'undefined') {
    self.CONSTANTS = CONSTANTS;
  }
}

// ============================================================================
// CommonJS EXPORT
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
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
  };
}
