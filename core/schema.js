/**
 * Core: Data Schemas & Models
 *
 * Consensus Schema - Single Source of Truth for data structures
 * across Background, Content Scripts, and UI
 *
 * @author Claude (Oracle Framework)
 * @date 2026-01-13
 */

// ============================================================================
// PRODUCT SCHEMA
// ============================================================================

/**
 * Product Schema
 * Represents a TikTok Shop product to be automated
 * 
 * @typedef {Object} Product
 * @property {string} id - Unique product identifier
 * @property {string} name - Product name
 * @property {string} [characterImageUrl] - Character/mascot image URL (optional)
 * @property {string} imageUrl - Main product image URL
 * @property {string} imagePrompt - Text prompt for image generation
 * @property {string} [videoPrompt] - Text prompt for video generation (optional)
 */

/**
 * Validate Product object
 * @param {Object} product - Product object to validate
 * @returns {boolean}
 */
function isValidProduct(product) {
  if (!product || typeof product !== 'object') return false;
  
  const requiredFields = ['id', 'name', 'imageUrl', 'imagePrompt'];
  for (const field of requiredFields) {
    if (!product[field]) return false;
  }
  
  return true;
}

// ============================================================================
// AUTOMATION STATE SCHEMA
// ============================================================================

/**
 * Automation State Schema
 * Tracks the current state of Google Flow automation
 * 
 * @typedef {Object} AutomationState
 * @property {string} status - Current status ('idle' | 'running' | 'completed' | 'error')
 * @property {string} currentMode - Current generation mode ('image' | 'video')
 * @property {string} [currentStep] - Current state machine step (optional)
 * @property {number} retryCount - Number of retry attempts
 * @property {FlowResult} [lastResult] - Last successful result (optional)
 * @property {string} [error] - Error message if status is 'error' (optional)
 */

/**
 * Create initial automation state
 * @param {string} mode - 'image' or 'video'
 * @returns {AutomationState}
 */
function createAutomationState(mode = 'image') {
  return {
    status: 'idle',
    currentMode: mode,
    currentStep: null,
    retryCount: 0,
    lastResult: null,
    error: null
  };
}

// ============================================================================
// FLOW RESULT SCHEMA
// ============================================================================

/**
 * Flow Result Schema
 * Represents the output of Google Flow generation
 * 
 * @typedef {Object} FlowResult
 * @property {string} flowProjectUrl - Google Flow project URL
 * @property {string} [generatedImageUrl] - Generated image URL (for image mode)
 * @property {string} [generatedVideoUrl] - Generated video URL (for video mode)
 * @property {number} timestamp - Unix timestamp of generation
 */

/**
 * Create Flow Result object
 * @param {string} projectUrl - Flow project URL
 * @param {Object} data - Additional data (imageUrl or videoUrl)
 * @returns {FlowResult}
 */
function createFlowResult(projectUrl, data = {}) {
  return {
    flowProjectUrl: projectUrl,
    generatedImageUrl: data.imageUrl || null,
    generatedVideoUrl: data.videoUrl || null,
    timestamp: Date.now()
  };
}

// ============================================================================
// EXPORTS (Browser Environment)
// ============================================================================

if (typeof window !== 'undefined') {
  window.isValidProduct = isValidProduct;
  window.createAutomationState = createAutomationState;
  window.createFlowResult = createFlowResult;
}
