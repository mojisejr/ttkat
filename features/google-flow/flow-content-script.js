/**
 * Feature C: Google Flow Automation - Content Script
 *
 * Purpose: Automate Google Flow project creation and image upload
 * Injected into: https://labs.google/fx/tools/flow
 *
 * Phase 2: START state, FILL_IMAGES state, helper functions
 * Phase 3: FILL_PROMPT state, GENERATE state, WAIT_RESULT state
 *
 * Author: Claude (Oracle Framework)
 * Date: 2025-12-27
 * @update 2025-12-31: Use log() helper instead of logger to avoid duplicate declaration
 */

// ============================================================================
// DEPENDENCIES - Load core utilities, human behavior and state machine
// ============================================================================

// Note: core/dom.js should be loaded via manifest.json before this script
// Human behavior functions and state machine are loaded separately

if (typeof window !== 'undefined' && !window.sleep) {
  console.warn('[FlowContentScript] core/dom.js should be loaded before this script');
}

// ============================================================================
// SELECTORS - From google-flow-structure.md (REAL DOM)
// ============================================================================
//
// Google Flow uses styled-components with random class names (sc-*)
// We use actual DOM elements verified by inspection
//
// DOM Sources: google-flow-structure.md
// - New Project: <button><i>add_2</i>New project</button>
// - Textarea: <textarea id="PINHOLE_TEXT_AREA_ELEMENT_ID">...
// - Add Button: <i>add</i>
// - Create Button: <i>arrow_forward</i>
// - Tune Icon: <i>tune</i>
// ============================================================================

const SELECTORS = {
  // Prompt input - Use ACTUAL ID from real DOM!
  // Source: google-flow-structure.md line 4.1
  promptInput: [
    'textarea#PINHOLE_TEXT_AREA_ELEMENT_ID',  // ← REAL ID (PRIMARY)
    'textarea[placeholder*="Generate an image"]',  // Fallback: placeholder text
    'textarea.sc-e586993-0',  // Fallback: styled-components class (may change)
    'textarea'  // Last resort
  ],

  // Generate button - Use icon text matching
  // Source: google-flow-structure.md line 8
  generateButton: [
    'button:has(i.google-symbols)',  // Button with google-symbols icon
    'i.google-symbols',  // Icon element (will search for text match)
    'button[type="submit"]',  // Fallback
    'button'  // Last resort (will use textMatch: 'arrow_forward')
  ],

  // Add button (+) - Use icon text
  // Source: google-flow-structure.md line 7
  addButton: [
    'button:has(i.google-symbols)',  // Button with google-symbols
    'i.google-symbols',  // Icon element
    'button.sc-d02e9a37-1',  // styled-components class (may change)
    'button'  // Last resort (will use textMatch: 'add')
  ],

  // Tune icon (for settings)
  // Source: google-flow-structure.md line 5
  tuneIcon: [
    'button:has(i)',  // Button with icon
    'i.google-symbols',  // Icon element
    'i.material-icons',  // Fallback
    '[aria-haspopup="dialog"]'  // Fallback: aria attribute
  ],

  // Generated image result
  // Sources: triple-bot reverse engineering + Google Flow inspection + DOM analysis
  generatedImage: [
    // 🔧 FIX 2025-01-01: Specific patterns first (from logs.md analysis)
    'img[alt^="Flow Image:"]',  // Most specific - alt starts with "Flow Image:"
    'img[src*="storage.googleapis.com/ai-sandbox-videofx"]',  // Exact Google Flow storage URL
    // Triple-bot patterns (fallback)
    '[role="img"]',  // Element with role="img"
    'img[alt]',  // Images with alt attribute
    'img[src*="data"]',  // Images with data in src
    '[data-response] img, [data-output] img, [data-result] img',  // JSON response data
    'img[src*="storage"]',  // Google storage URLs
    'img[src*="google"]',  // Google hosted images
    'img[src*="generated"]',  // If contains "generated"
    'img[src*="flow"]',  // If contains "flow"
    'img[class*="result"]',  // Class-based
    'img'  // Last resort - will be filtered by size check
  ],

  // Loading indicator
  loadingIndicator: [
    '.loading',
    '.spinner',
    '[class*="loading"]',
    '[class*="spinner"]',
    'progress'
  ],

  // Generated video result (Frames to Video mode)
  generatedVideo: [
    'video[src*="storage.googleapis.com/ai-sandbox-videofx/video"]',  // Primary: Google Flow video storage
    'video[src*="storage.googleapis.com"]',  // Fallback: any Google storage video
    '[role="presentation"] video',  // Role-based
    'video[src^="blob:"]',  // Blob URLs (sometimes used temporarily)
    'video[poster]',  // Videos with poster images
    'video'  // Last resort - will be filtered by URL validation
  ],

  // Phase 3: Video Mode Selectors
  modeTrigger: [
    'header button[role="combobox"]', // Top-left dropdown is usually in a header/toolbar
    'main button[role="combobox"]',
    'button[role="combobox"]',        // Generic fallback
    'button:has(span:contains("Create Image"))',
    'button:has(span:contains("Frames to Video"))'
  ],
  
  modeMenu: '[role="listbox"], [role="menu"]',
  modeOption: '[role="option"], [role="menuitem"]'
};

// ============================================================================
// STATE TRACKING - Track upload progress across retries
// ============================================================================

/**
 * Storage key for upload state
 */
const UPLOAD_STATE_KEY = 'googleFlow_uploadState';

/**
 * Get uploaded images state from sessionStorage
 * @returns {Object} { character: boolean, product: boolean }
 */
function getUploadedImages() {
  try {
    const stored = sessionStorage.getItem(UPLOAD_STATE_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch (error) {
    log('Failed to parse upload state', 'FlowContentScript', 'warn', { error: error.message });
  }
  return { character: false, product: false };
}

/**
 * Set uploaded images state to sessionStorage
 * @param {Object} state - { character: boolean, product: boolean }
 */
function setUploadedImages(state) {
  try {
    sessionStorage.setItem(UPLOAD_STATE_KEY, JSON.stringify(state));
    log('Upload state saved', 'FlowContentScript', 'debug', state);
  } catch (error) {
    log('Failed to save upload state', 'FlowContentScript', 'warn', { error: error.message });
  }
}

/**
 * Clear uploaded images state (call when starting new project)
 */
function clearUploadState() {
  try {
    sessionStorage.removeItem(UPLOAD_STATE_KEY);
    log('Upload state cleared', 'FlowContentScript', 'debug');
  } catch (error) {
    log('Failed to clear upload state', 'FlowContentScript', 'warn', { error: error.message });
  }
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Find element by text content (for Google Flow styled-components)
 * @param {string} tagName - Tag name to search (e.g., 'button', 'i')
 * @param {string} textPattern - Text pattern to match
 * @param {Object} options - Options
 * @returns {HTMLElement|null}
 */
function _findByText(tagName, textPattern, options = {}) {
  const { exact = false, caseSensitive = false, excludePatterns = [] } = options;

  const elements = document.getElementsByTagName(tagName);
  log(`_findByText: searching ${elements.length} ${tagName} elements for "${textPattern}"`, 'FlowContentScript', 'debug', {
    exact,
    caseSensitive,
    excludePatterns
  });

  for (const el of elements) {
    const textContent = el.textContent?.trim() || '';
    const searchText = caseSensitive ? textContent : textContent.toLowerCase();
    const searchPattern = caseSensitive ? textPattern : textPattern.toLowerCase();

    // Check if text matches pattern
    let matches = false;
    if (exact) {
      matches = (searchText === searchPattern);
    } else {
      matches = searchText.includes(searchPattern);
    }

    // Check exclusions (e.g., don't match "Edit project" when looking for "New project")
    if (matches && excludePatterns.length > 0) {
      for (const excludePattern of excludePatterns) {
        const pattern = caseSensitive ? excludePattern : excludePattern.toLowerCase();
        if (searchText.includes(pattern)) {
          matches = false;
          log(`Element excluded due to pattern: ${excludePattern}`, 'FlowContentScript', 'debug', {
            textContent: textContent.substring(0, 50)
          });
          break;
        }
      }
    }

    if (matches) {
      log(`Found by text: "${textPattern}" in ${tagName}`, 'FlowContentScript', 'debug', {
        tagName: el.tagName,
        className: el.className,
        id: el.id,
        textContent: textContent.substring(0, 50)
      });
      return el;
    }
  }

  log(`No match found for "${textPattern}" in ${elements.length} ${tagName} elements`, 'FlowContentScript', 'debug');
  return null;
}

/**
 * Find icon element by text content
 * Google Flow uses <i> tags with text like "add", "arrow_forward", "tune"
 * @param {string} iconText - Text to find in icon element
 * @returns {HTMLElement|null}
 */
function _findByIconText(iconText) {
  return _findByText('i', iconText, { exact: false, caseSensitive: false });
}

/**
 * Find "New Project" button specifically
 * Excludes "Edit project" and "Delete project" buttons
 * @returns {HTMLElement|null}
 */
function _findNewProjectButton() {
  // Find button with "New" text but exclude "Edit" and "Delete"
  return _findByText('button', 'New', {
    exact: false,
    caseSensitive: false,
    excludePatterns: ['Edit', 'Delete']
  });
}

/**
 * Find element with multiple selector patterns (robust)
 * Enhanced with text-based search for styled-components
 * @param {string|string[]} selectors - Selector or array of selectors
 * @param {Object} options - Options
 * @returns {Promise<HTMLElement|null>}
 */
async function findElement(selectors, options = {}) {
  const {
    timeout = 5000,
    retryInterval = 500,
    visible = true,
    textMatch = null,  // Text content to match (for button/i tags)
    iconText = null    // Icon text to match (for i tags)
  } = options;

  const startTime = Date.now();

  log(`findElement: searching for ${Array.isArray(selectors) ? selectors.join(', ') : selectors}`, 'FlowContentScript', 'debug', {
    timeout,
    retryInterval,
    visible,
    textMatch,
    iconText
  });

  // Normalize to array
  if (typeof selectors === 'string') {
    selectors = [selectors];
  }

  while (Date.now() - startTime < timeout) {
    // Try each selector strategy
    for (const selector of selectors) {
      try {
        let element = null;

        // Strategy 1: Standard querySelector
        element = document.querySelector(selector);

        // Strategy 2: Text-based search for generic tags
        if (!element) {
          if (textMatch && (selector === 'button' || selector === 'a')) {
            element = _findByText(selector, textMatch, { exact: false, caseSensitive: false });
            if (element) {
              log(`Found by textMatch: "${textMatch}"`, 'FlowContentScript', 'debug');
            }
          } else if (iconText && selector === 'i.google-symbols') {
            element = _findByIconText(iconText);
            if (element) {
              log(`Found by iconText: "${iconText}"`, 'FlowContentScript', 'debug');
            }
          }
        }

        // Strategy 3: If element is an icon, find parent button
        if (!element && selector === 'i.google-symbols' && iconText) {
          const icon = _findByIconText(iconText);
          if (icon) {
            element = icon.closest('button');
            if (element) {
              log(`Found parent button of icon "${iconText}"`, 'FlowContentScript', 'debug');
            }
          }
        }

        // Check visibility if required
        if (element && visible) {
          const rect = element.getBoundingClientRect();
          const isVisible = rect.width > 0 && rect.height > 0;
          if (!isVisible) {
            log(`Element found but not visible: ${selector}`, 'FlowContentScript', 'debug');
            element = null;
          }
        }

        if (element) {
          log(`Element found: ${selector}`, 'FlowContentScript', 'info', {
            tagName: element.tagName,
            className: element.className,
            id: element.id,
            textContent: element.textContent?.substring(0, 50)
          });
          return element;
        }
      } catch (e) {
        // Selector failed, try next
        log(`Selector failed: ${selector}`, 'FlowContentScript', 'warn', { error: e.message });
        continue;
      }
    }

    // Wait before retry
    await sleep(retryInterval);
  }

  // Log failure with debugging info
  log(`Element not found after ${timeout}ms`, 'FlowContentScript', 'error', {
    selectors,
    textMatch,
    iconText,
    availableElements: {
      buttons: document.getElementsByTagName('button').length,
      textareas: document.getElementsByTagName('textarea').length,
      inputs: document.getElementsByTagName('input').length,
      icons: document.getElementsByTagName('i').length
    },
    url: window.location.href,
    title: document.title
  });

  return null;
}

/**
 * Find all elements matching selector
 * @param {string|string[]} selectors - Selector or array of selectors
 * @returns {NodeList|Array}
 */
async function findElements(selectors) {
  if (typeof selectors === 'string') {
    selectors = [selectors];
  }

  for (const selector of selectors) {
    try {
      const elements = document.querySelectorAll(selector);
      if (elements && elements.length > 0) {
        return Array.from(elements);
      }
    } catch (e) {
      continue;
    }
  }

  return [];
}

/**
 * Upload image to input element (base64 to blob)
 * @param {HTMLElement} inputElement - File input element
 * @param {string} base64Data - Base64 image data
 * @returns {Promise<boolean>}
 */
async function uploadImage(inputElement, base64Data) {
  try {
    log('Uploading image to input element', 'FlowContentScript', 'debug', {
      tagName: inputElement.tagName,
      type: inputElement.type,
      dataUrlLength: base64Data.length
    });

    // Convert base64 to blob
    const response = await fetch(base64Data);
    const blob = await response.blob();

    // Create file object
    const file = new File([blob], 'image.png', { type: 'image/png' });

    log('Image blob created', 'FlowContentScript', 'debug', {
      size: blob.size,
      type: blob.type
    });

    // Create data transfer object
    const dt = new DataTransfer();
    dt.items.add(file);

    // Set files on input
    inputElement.files = dt.files;

    // Dispatch change event
    const changeEvent = new Event('change', { bubbles: true });
    inputElement.dispatchEvent(changeEvent);

    // Dispatch input event
    const inputEvent = new Event('input', { bubbles: true });
    inputElement.dispatchEvent(inputEvent);

    log('Image uploaded successfully', 'FlowContentScript', 'info');
    return true;
  } catch (error) {
    log('Image upload failed', 'FlowContentScript', 'error', {
      error: error.message,
      stack: error.stack
    });
    return false;
  }
}

// ============================================================================
// ADD BUTTON HELPERS - Google Flow Image Upload Pattern
// ============================================================================
// Google Flow hides <input type="file"> until user clicks "add" button
// Pattern: Click add button → Wait for input to appear → Set files → Dispatch events
// Reference: ψ/lab/triple-bot-reverse/beautified/aistudio-content-script.beautified.js
// ============================================================================

/**
 * หาปุ่ม add ทั้งหมดในหน้า
 * 🔧 FIX: Find ALL add buttons (not just visible ones)
 * Button lifecycle: [add] → [loading] → [preview] + new [add]
 * Stage 2 (loading) has offsetParent = null - we need to find it anyway
 *
 * @returns {HTMLElement[]} Array of add buttons (all stages)
 */
function findAllAddButtons() {
  const buttons = document.getElementsByTagName('button');
  const addButtons = Array.from(buttons).filter(btn => {
    const text = btn.textContent?.trim() || '';
    // Support generic "add" and specific Frame labels in Video mode
    return text === 'add' || text.includes('First Frame') || text.includes('Last Frame');
  });
  log(`Found ${addButtons.length} potential upload buttons on page`, 'FlowContentScript', 'debug');
  return addButtons;
}

/**
 * หาปุ่ม add ตามลำดับ (0 = first, 1 = second, ...)
 * 🔧 FIX: Only return clickable buttons (offsetParent !== null)
 * @param {number} index - Index of add button
 * @returns {HTMLElement|null}
 */
function findAddButtonByIndex(index) {
  const addButtons = findAllAddButtons();

  if (index >= addButtons.length) {
    log(`Add button at index ${index} not found (only ${addButtons.length} available)`, 'FlowContentScript', 'warn');
    return null;
  }

  const button = addButtons[index];

  // 🔧 FIX: Check if button is actually clickable (not in loading stage)
  if (button.offsetParent === null) {
    log(`Add button at index ${index} is not clickable (loading stage)`, 'FlowContentScript', 'warn', {
      text: button.textContent?.trim()
    });
    return null;
  }

  log(`Returning clickable add button at index ${index}`, 'FlowContentScript', 'debug');
  return button;
}

/**
 * Click ปุ่ม add และรอ input type="file" ปรากฏ
 * @param {number} index - Index of add button (0 = first)
 * @returns {Promise<HTMLInputElement>} File input element
 */
async function clickAddButtonAndWait(index) {
  log(`Clicking add button at index ${index}`, 'FlowContentScript', 'info');

  const btn = findAddButtonByIndex(index);
  if (!btn) {
    throw new Error(`Add button at index ${index} not found`);
  }

  // Check if button already has a file input inside it (common in React)
  const innerInput = btn.querySelector('input[type="file"]');
  if (innerInput) {
    log('Found file input inside add button', 'FlowContentScript', 'debug');
    // We still click to ensure any React state associated with the click is triggered
  }

  // Human click with behavior
  await humanClick(btn);

  // Poll for input[type="file"] to appear (up to 5 seconds)
  for (let i = 0; i < 25; i++) {
    await sleep(200);

    // Find all file inputs
    const fileInputs = document.querySelectorAll('input[type="file"]');
    
    // Log occasionally to help debug
    if (i % 5 === 0) {
      log(`Polling for file input... Found ${fileInputs.length} total inputs`, 'FlowContentScript', 'debug');
    }

    if (fileInputs.length > index) {
      log(`File input appeared at index ${index}`, 'FlowContentScript', 'debug');
      return fileInputs[index];
    }
    
    // Fallback: If we have ANY file input and we've waited a bit, maybe it's the one?
    // In some modes, the index might not match if there are hidden inputs elsewhere
    if (i > 10 && fileInputs.length > 0) {
      log(`Timeout approaching, falling back to first available file input (total: ${fileInputs.length})`, 'FlowContentScript', 'warn');
      return fileInputs[0];
    }
  }

  throw new Error(`File input did not appear after clicking add button at index ${index}. Found ${document.querySelectorAll('input[type="file"]').length} inputs total.`);
}

/**
 * Upload รูปผ่านปุ่ม add (เต็ม flow)
 * 🔧 REFACTORED: Support both base64 data URLs and external image URLs
 *
 * @param {string} imageUrlOrData - Base64 data URL OR external image URL
 * @param {string} type - Image type ('character' or 'product')
 * @param {number} addIndex - Index of add button (0 = character, 1 = product)
 */
async function uploadImageViaAddButton(imageUrlOrData, type, addIndex) {
  log(`Uploading ${type} image via add button index ${addIndex}`, 'FlowContentScript', 'info', {
    urlType: imageUrlOrData?.startsWith('data:') ? 'base64' : 'external',
    urlPreview: imageUrlOrData?.substring(0, 50)
  });

  // ========================================
  // Step 1: Convert to File (base64 or external URL)
  // ========================================
  let file;

  if (imageUrlOrData?.startsWith('data:')) {
    // Base64 data URL - convert directly
    log('Detected base64 data URL', 'FlowContentScript', 'debug');
    const filename = type === 'character' ? 'character.png' : 'product.png';
    file = await _base64ToFile(imageUrlOrData, filename);
  } else {
    // External URL - fetch first
    log('Detected external URL, fetching...', 'FlowContentScript', 'debug');
    try {
      file = await _fetchAndConvertImage(imageUrlOrData);
    } catch (error) {
      log(`Failed to fetch external image: ${error.message}`, 'FlowContentScript', 'error');
      throw new Error(`Failed to fetch ${type} image from external URL: ${error.message}`);
    }
  }

  // ========================================
  // Step 2: Click add button and get input
  // ========================================
  log('Clicking add button to open file picker...', 'FlowContentScript', 'debug');
  const fileInput = await clickAddButtonAndWait(addIndex);

  // ========================================
  // Step 3: Upload File to input
  // ========================================
  const uploadSuccess = await _uploadFileToInput(fileInput, file);

  if (!uploadSuccess) {
    throw new Error(`Failed to upload ${type} file to input element`);
  }

  // ========================================
  // Step 4: Wait for upload processing
  // ========================================
  log('Waiting for upload processing...', 'FlowContentScript', 'debug');
  await sleep(1500 + Math.random() * 1000);

  // ========================================
  // Step 5: Handle crop modal (ReactCrop)
  // ========================================
  log('Checking for crop modal...', 'FlowContentScript', 'debug');
  const cropResult = await clickCropAndSave();

  if (!cropResult) {
    // Crop modal not found - could mean:
    // - Upload failed silently
    // - Image doesn't need cropping
    // - Modal appeared and disappeared very quickly
    log('Crop modal not found after upload', 'FlowContentScript', 'warn', {
      type,
      note: 'Upload may have succeeded without crop, or may have failed'
    });
    // Don't throw - let caller decide based on retry logic
  }

  log(`${type} image upload flow completed`, 'FlowContentScript', 'info');
}

/**
 * รอ ReactCrop modal และกด "Crop and Save"
 * Google Flow shows crop modal after image upload
 * @returns {Promise<boolean>} true สำเร็จ, false ไม่เจอ modal (skip)
 */
async function clickCropAndSave() {
  log('Waiting for ReactCrop modal...', 'FlowContentScript', 'debug');

  // Poll สำหรับ modal ปรากฏ (max 5 วินาที = 25 × 200ms)
  for (let i = 0; i < 25; i++) {
    await sleep(200);

    // หาปุ่ม "Crop and Save"
    const btn = _findByText('button', 'Crop and Save', {
      exact: false,
      caseSensitive: false
    });

    if (btn) {
      log('Crop and Save button found, clicking...', 'FlowContentScript', 'info');

      // Human click
      await humanClick(btn);

      // รอ modal ปิด
      await sleep(1000 + Math.random() * 500);

      log('Crop modal handled successfully', 'FlowContentScript', 'info');
      return true;
    }
  }

  // ไม่เจอ modal → อาจ skip ได้ (บางรูปไม่ต้อง crop หรือ modal ผ่านไปแล้ว)
  log('No crop modal found (may have been skipped or already handled)', 'FlowContentScript', 'warn');
  return false;
}

/**
 * Wait for element to appear in DOM
 * @param {string|string[]} selectors - Selector(s) to wait for
 * @param {number} timeout - Maximum wait time in ms
 * @returns {Promise<HTMLElement|null>}
 */
async function waitForElement(selectors, timeout = 10000) {
  return findElement(selectors, { timeout });
}

// ============================================================================
// IMAGE CONVERSION HELPERS - Support for base64 and external URLs
// ============================================================================

/**
 * Convert base64 data URL to File object
 * @param {string} base64Data - Base64 data URL (data:image/...)
 * @param {string} filename - Filename for the file
 * @returns {Promise<File>}
 */
async function _base64ToFile(base64Data, filename = 'image.png') {
  log('Converting base64 to File...', 'FlowContentScript', 'debug', {
    dataUrlLength: base64Data.length,
    filename
  });

  const response = await fetch(base64Data);
  const blob = await response.blob();

  const file = new File([blob], filename, { type: blob.type });

  log('Base64 converted to File', 'FlowContentScript', 'debug', {
    size: blob.size,
    type: blob.type
  });

  return file;
}

/**
 * Fetch external image URL and convert to File
 * @param {string} url - External image URL
 * @returns {Promise<File>}
 */
async function _fetchAndConvertImage(url) {
  log('Fetching external image...', 'FlowContentScript', 'debug', { url });

  try {
    const response = await fetch(url, { mode: 'cors' });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    const blob = await response.blob();

    // Extract filename from URL or use default
    const urlParts = url.split('/');
    const filename = urlParts[urlParts.length - 1] || 'image.jpg';

    const file = new File([blob], filename, { type: blob.type });

    log('External image fetched and converted', 'FlowContentScript', 'debug', {
      size: blob.size,
      type: blob.type,
      filename
    });

    return file;
  } catch (error) {
    log('Failed to fetch external image', 'FlowContentScript', 'error', {
      url,
      error: error.message
    });
    throw error;
  }
}

/**
 * Upload File object to input element
 * @param {HTMLInputElement} inputElement - File input element
 * @param {File} file - File object to upload
 * @returns {Promise<boolean>}
 */
async function _uploadFileToInput(inputElement, file) {
  try {
    log('Uploading file to input element', 'FlowContentScript', 'debug', {
      tagName: inputElement.tagName,
      type: inputElement.type,
      filename: file.name,
      size: file.size
    });

    // Create data transfer object
    const dt = new DataTransfer();
    dt.items.add(file);

    // Set files on input
    inputElement.files = dt.files;

    // Dispatch change event
    const changeEvent = new Event('change', { bubbles: true });
    inputElement.dispatchEvent(changeEvent);

    // Dispatch input event
    const inputEvent = new Event('input', { bubbles: true });
    inputElement.dispatchEvent(inputEvent);

    log('File uploaded successfully', 'FlowContentScript', 'info', {
      filename: file.name
    });

    return true;
  } catch (error) {
    log('File upload failed', 'FlowContentScript', 'error', {
      error: error.message,
      stack: error.stack
    });
    return false;
  }
}

// ============================================================================
// SETTINGS CONFIGURATION - Aspect Ratio & Output per Prompt
// ============================================================================

/**
 * Configure Google Flow settings
 * - Aspect Ratio → Portrait (9:16)
 * - Output per prompt → 1
 *
 * Flow:
 * 1. Click tune icon (open settings panel)
 * 2. Click Aspect Ratio dropdown
 * 3. Select "Portrait"
 * 4. Click Output per prompt dropdown
 * 5. Select "1"
 *
 * @returns {Promise<boolean>} true สำเร็จ, false ไม่สำเร็จ
 */
async function configureSettings() {
  log('Configuring Google Flow settings...', 'FlowContentScript', 'info');

  try {
    // Random mouse wander (simulate looking around)
    await randomMouseWander(1, 2);

    // ========================================
    // Step 1: Click tune icon (open settings panel)
    // ========================================
    log('Step 1: Clicking tune icon to open settings panel', 'FlowContentScript', 'debug');

    // 🔧 FIX: Find tune icon by distance from textarea (not navbar!)
    // Strategy: Find all tune icons, then pick the one closest to textarea
    let tuneIcon = null;

    const textarea = document.querySelector('#PINHOLE_TEXT_AREA_ELEMENT_ID');
    if (!textarea) {
      log('Textarea not found - cannot locate tune icon', 'FlowContentScript', 'warn');
    } else {
      // Find all buttons with aria-haspopup="dialog" (settings buttons)
      const allSettingsButtons = document.querySelectorAll('button[aria-haspopup="dialog"]');

      log(`Found ${allSettingsButtons.length} settings buttons, finding closest to textarea...`, 'FlowContentScript', 'debug');

      let closestDistance = Infinity;
      const textareaRect = textarea.getBoundingClientRect();

      // Find the tune icon closest to textarea (not navbar!)
      for (const btn of allSettingsButtons) {
        const icon = btn.querySelector('i');
        if (icon && icon.textContent?.includes('tune')) {
          const btnRect = btn.getBoundingClientRect();

          // Calculate vertical distance (ignore horizontal distance)
          const distance = Math.abs(btnRect.top - textareaRect.top);

          log(`Tune icon found at distance ${distance}px from textarea`, 'FlowContentScript', 'debug', {
            distance,
            btnTop: btnRect.top,
            textareaTop: textareaRect.top
          });

          // Pick the closest one (should be within 500px for textarea panel)
          if (distance < closestDistance && distance < 500) {
            closestDistance = distance;
            tuneIcon = btn;
          }
        }
      }

      if (tuneIcon) {
        log(`Tune icon found at ${closestDistance}px from textarea`, 'FlowContentScript', 'info');
      } else {
        log('No tune icon found near textarea (may be in navbar)', 'FlowContentScript', 'warn');
      }
    }

    if (!tuneIcon) {
      log('Tune icon not found - settings panel may already be open or element changed', 'FlowContentScript', 'warn');
      // Continue anyway - panel might already be open
    } else {
      log('Tune icon found, clicking...', 'FlowContentScript', 'info');
      await humanClick(tuneIcon);
      await sleep(500 + Math.random() * 500);
    }

    // Wait for settings panel to appear
    await sleep(800 + Math.random() * 400);

    // ========================================
    // Step 2: Click Aspect Ratio dropdown
    // ========================================
    log('Step 2: Clicking Aspect Ratio dropdown', 'FlowContentScript', 'debug');

    // Find Aspect Ratio button (from logs.md)
    // <button><span class="...">Aspect Ratio</span><span>...Landscape (16:9)</span></button>
    // 🔧 FIX: Use visible: false - buttons may be in DOM but not "visible" according to getBoundingClientRect
    const aspectRatioBtn = await findElement([
      'button:has([class*="sc-4b3fbad9-3"])',  // Styled container
      'button'                                    // Last resort
    ], {
      timeout: 5000,
      visible: false  // ← Fix: Don't check visibility, some elements are in DOM but report as not visible
    });

    // Filter by text content (find button containing "Aspect Ratio")
    if (aspectRatioBtn) {
      const allButtons = document.getElementsByTagName('button');
      let aspectRatioButton = null;

      for (const btn of allButtons) {
        const text = btn.textContent || '';
        if (text.includes('Aspect Ratio') || (text.includes('Ratio') && text.includes('16:9'))) {
          aspectRatioButton = btn;
          log('Aspect Ratio button found by text', 'FlowContentScript', 'info', {
            text: text.substring(0, 50)
          });
          break;
        }
      }

      if (aspectRatioButton) {
        await humanClick(aspectRatioButton);
        await sleep(500 + Math.random() * 300);

        // ========================================
        // Step 3: Select "Portrait" option (index 1)
        // ========================================
        log('Step 3: Selecting Portrait option (index 1)', 'FlowContentScript', 'debug');

        // Poll for dropdown options to appear
        for (let i = 0; i < 15; i++) {
          await sleep(200);

          // Find all options in the dropdown
          // From DOM: <div role="option">Landscape (16:9)</div>, <div role="option">Portrait (9:16)</div>
          const options = document.querySelectorAll('[role="option"]');

          if (options.length >= 2) {
            log(`Found ${options.length} aspect ratio options`, 'FlowContentScript', 'debug', {
              options: Array.from(options).map(opt => opt.textContent?.trim())
            });

            // Index 0 = Landscape (16:9), Index 1 = Portrait (9:16)
            const portraitOption = options[1];

            log('Portrait option found (index 1), clicking...', 'FlowContentScript', 'info', {
              text: portraitOption.textContent?.trim()
            });

            await humanClick(portraitOption);
            await sleep(400 + Math.random() * 300);
            break;
          }
        }

        // Thinking pause
        await thinkingPause(500, 1200);
      }
    }

    // ========================================
    // Step 4: Click Output per prompt dropdown
    // ========================================
    log('Step 4: Clicking Output per prompt dropdown', 'FlowContentScript', 'debug');

    // Find Output button (from logs.md)
    // <button><span class="...">Outputs per prompt</span><span>2</span></button>
    // 🔧 FIX: Use visible: false - buttons may be in DOM but not "visible"
    const outputBtn = await findElement([
      'button:has([class*="sc-65325eee-9"])',  // Styled container
      'button'                                   // Last resort
    ], {
      timeout: 5000,
      visible: false  // ← Fix: Don't check visibility
    });

    // Filter by text content (find button containing "Outputs per prompt")
    if (outputBtn) {
      const allButtons = document.getElementsByTagName('button');
      let outputButton = null;

      for (const btn of allButtons) {
        const text = btn.textContent || '';
        if (text.includes('Outputs per prompt') || (text.includes('Outputs') && text.includes('prompt'))) {
          outputButton = btn;
          log('Output per prompt button found by text', 'FlowContentScript', 'info', {
            text: text.substring(0, 50)
          });
          break;
        }
      }

      if (outputButton) {
        await humanClick(outputButton);
        await sleep(500 + Math.random() * 300);

        // ========================================
        // Step 5: Select "1" option (index 0)
        // ========================================
        log('Step 5: Selecting "1" output option (index 0)', 'FlowContentScript', 'debug');

        // Poll for dropdown options to appear
        for (let i = 0; i < 15; i++) {
          await sleep(200);

          // Find all options in the dropdown
          // From DOM: <div role="option">1</div>, <div role="option">2</div>, ...
          const options = document.querySelectorAll('[role="option"]');

          if (options.length >= 1) {
            log(`Found ${options.length} output options`, 'FlowContentScript', 'debug', {
              options: Array.from(options).map(opt => opt.textContent?.trim())
            });

            // Index 0 = "1", Index 1 = "2" (default), Index 2 = "3", ...
            const optionOne = options[0];

            log('Option "1" found (index 0), clicking...', 'FlowContentScript', 'info', {
              text: optionOne.textContent?.trim()
            });

            await humanClick(optionOne);
            await sleep(400 + Math.random() * 300);
            break;
          }
        }

        // Thinking pause
        await thinkingPause(500, 1200);
      }
    }

    log('Settings configuration completed', 'FlowContentScript', 'info');
    return true;

  } catch (error) {
    log(`Settings configuration failed: ${error.message}`, 'FlowContentScript', 'error', {
      error: error.message,
      stack: error.stack
    });
    // Don't throw - continue with automation even if settings fail
    return false;
  }
}

// ============================================================================
// PHASE 3: VIDEO GENERATION HELPERS (Frames to Video)
// ============================================================================

/**
 * Switch Generation Mode (Text to Video <-> Frames to Video)
 * @param {string} targetMode - 'Text to Video' or 'Frames to Video'
 * @returns {Promise<boolean>}
 */
async function switchMode(targetMode) {
  log(`Switching mode to: ${targetMode}`, 'FlowContentScript', 'info');
  
  try {
    // 1. Check current mode (by looking for trigger text)
    const indicators = await findElements(SELECTORS.modeTrigger);
    let currentModeBtn = null;
    
    // Strategy: The button itself usually contains the text of the selected mode
    for (const btn of indicators) {
       log(`Testing button for mode indicator: "${btn.textContent}"`, 'FlowContentScript', 'debug');
       // Search for known mode strings
       if (['Frames to Video', 'Text to Video', 'Create Image', 'Ingredients', 'Image to Image'].some(m => btn.textContent.includes(m))) {
          currentModeBtn = btn;
          break;
       }
    }
    
    if (!currentModeBtn) {
       // Fallback: Try to find ANY combobox
       currentModeBtn = await findElement('button[role="combobox"]');
    }

    if (!currentModeBtn) {
       log('Mode switcher not found', 'FlowContentScript', 'warn');
       return false;
    }

    log(`Current mode button text: "${currentModeBtn.textContent}"`, 'FlowContentScript', 'debug');

    if (currentModeBtn.textContent.includes(targetMode)) {
      log(`Already in ${targetMode} mode`, 'FlowContentScript', 'info');
      return true;
    }

    // 2. Open Menu
    log('Clicking mode switcher...', 'FlowContentScript', 'debug');
    await humanClick(currentModeBtn);
    
    await sleep(800); // Wait for animation

    // 3. Select Option
    // Radix UI often puts the listbox at the end of the body, so we search document-wide
    const options = await findElements(SELECTORS.modeOption);
    log(`Found ${options.length} mode options`, 'FlowContentScript', 'debug');
    
    const targetOption = options.find(opt => opt.textContent.includes(targetMode));
    
    if (targetOption) {
       log(`Found option: ${targetOption.textContent}, clicking...`, 'FlowContentScript', 'info');
       await humanClick(targetOption);
       
       // Increased wait for mode switch transition - frames to video mode can be heavy
       log('Waiting for mode transition to settle...', 'FlowContentScript', 'debug');
       await sleep(3000); 
       
       return true;
    } else {
       log(`Option "${targetMode}" not found`, 'FlowContentScript', 'error');
       // Try clicking button again to close
       await humanClick(currentModeBtn);
       return false;
    }

  } catch (error) {
    log(`Error switching mode: ${error.message}`, 'FlowContentScript', 'error');
    return false;
  }
}

/**
 * Upload Start Frame for Video
 * Uses the same add button mechanism but ensures we are in Frames to Video mode first
 */
async function uploadStartFrame(imageUrl) {
   log('Uploading Start Frame for Video (Frames to Video)...', 'FlowContentScript', 'info');

   // Helper: Find the specific container button
   const findFirstFrameBtn = () => Array.from(document.querySelectorAll('button'))
       .find(btn => btn.textContent.includes('First Frame'));

   // 1. Clear existing image if present
   let firstFrameBtn = findFirstFrameBtn();
   
   if (firstFrameBtn) {
      // Check for close/remove icon inside the button
      const closeButton = firstFrameBtn.querySelector('.material-icons, .google-symbols, i');
      const hasCloseIcon = closeButton && (
          closeButton.textContent.includes('close') || 
          closeButton.textContent.includes('cancel') ||
          closeButton.classList.contains('close') ||
          closeButton.classList.contains('fJfKrq') // Specific class from logs
      );
      
      if (hasCloseIcon) {
          log('Existing image found in First Frame slot. Clearing it first...', 'FlowContentScript', 'info');
          
          // Click to remove
          await humanClick(firstFrameBtn);
          
          // CRITICAL FIX: Poll for button to transition to "ready to upload" state
          // Wait for React to re-render and button to show "add" icon (not "close")
          let buttonReady = false;
          for (let i = 0; i < 30; i++) { // 6 seconds max
              await sleep(200);
              
              // Re-query all buttons because DOM structure might have changed
              const allAddButtons = findAllAddButtons();
              if (allAddButtons.length === 0) {
                  continue; // Still transitioning, keep polling
              }
              
              // Check if first button is in "add" state (ready for upload)
              const firstBtn = allAddButtons[0];
              const iconText = firstBtn?.querySelector('i')?.textContent || '';
              const buttonText = firstBtn?.textContent || '';
              
              // Button is ready if:
              // - It has "add" text/icon AND
              // - It does NOT have "close" or "cancel" icon
              const hasAddIcon = iconText.includes('add') || buttonText.includes('add');
              const hasCloseIcon = iconText.includes('close') || iconText.includes('cancel');
              
              if (hasAddIcon && !hasCloseIcon) {
                  buttonReady = true;
                  log('Button transitioned to "ready" state (add icon present)', 'FlowContentScript', 'info');
                  break;
              }
              
              if (i % 5 === 0) {
                  log(`Polling for button state transition... (${i}/30)`, 'FlowContentScript', 'debug');
              }
          }
          
          if (!buttonReady) {
              throw new Error('Button did not return to "add" state after clearing. React render timeout.');
          }
          
          await sleep(500); // Final pause for any remaining React effects
      }
   }

   // 2. Upload the correct imageUrl
   // Re-get all buttons because clearing might have triggered a re-render
   const allButtons = findAllAddButtons();
   
   if (allButtons.length === 0) {
       throw new Error('Critical: No upload buttons found on page. UI may not be ready.');
   }
   
   // SMART TARGETING: Try to find "First Frame" in button or nearby context
   // But since Google Flow buttons only contain "add" text (without aria-label),
   // we use POSITIONAL LOGIC: In "Frames to Video" mode, the first upload button
   // is ALWAYS the "First Frame" slot by design.
   let targetIndex = allButtons.findIndex(btn => {
       // Try to find via text content (rare, but worth checking)
       if (btn.textContent.includes('First Frame')) return true;
       
       // Try to find via parent/sibling context
       const parentText = btn.parentElement?.textContent || '';
       if (parentText.includes('First Frame')) return true;
       
       return false;
   });
   
   // Smart Fallback: Use Index 0 (First Button = First Frame in Video Mode)
   if (targetIndex === -1) {
       log('Could not identify "First Frame" by text. Using positional logic (Index 0)', 'FlowContentScript', 'info');
       targetIndex = 0;
   }
   
   log(`Targeting upload button at index ${targetIndex} for Start Frame`, 'FlowContentScript', 'info');
   return uploadImageViaAddButton(imageUrl, 'start_frame', targetIndex);
}

// Export functions for usage in background/state machine (via message passing)
window.flowAutomation = {
    ...window.flowAutomation, // Preserve existing
    switchMode,
    uploadStartFrame
};
// ============================================================================

/**
 * START State Handler (Phase 2)
 * Find and click "New Project" button
 * Note: Button text is "New project" (lowercase 'p') per user documentation
 * Fix: Exclude "Edit project" and "Delete project" to avoid wrong button
 */
// ============================================================================
// STATE HANDLERS (STRICT SEPARATION)
// ============================================================================

/**
 * Handle START State - Main Router
 * Delegates to specific handlers based on mode to prevent cross-contamination
 */
async function handleStartState(data) {
  const mode = data.mode || currentMode || 'image'; // Default to image for safety
  
  log(`START State Router: Routing to ${mode} handler`, 'FlowContentScript', 'info', { 
    mode, 
    reuseProject: data.reuseProject 
  });

  if (mode === 'video') {
    return handleVideoStartState(data);
  } else {
    return handleImageStartState(data);
  }
}

/**
 * START State Handler - IMAGE FLOW (STRICT RESTORATION)
 * Logic: Click "New Project" -> Wait Navigation -> FILL_IMAGES
 * GUARANTEE: NO reuseProject or switchMode logic here
 */
async function handleImageStartState(data) {
  log('START State [IMAGE]: Starting new project sequence', 'FlowContentScript', 'info');

  // Clear upload state
  clearUploadState();

  try {
    // Check stop flag
    if (await checkStop()) return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });

    // 1. Random mouse wander
    await randomMouseWander(2, 3);

    // 2. Find "New Project" button (Standard logic)
    const newProjectBtn = await _findNewProjectButton();

    if (!newProjectBtn) {
      log('New Project button not found', 'FlowContentScript', 'error');
      if (incrementRetry()) {
        await sleep(2000);
        return executeState(FLOW_STATES.START); // Re-run router
      }
      return transitionTo(FLOW_STATES.ERROR, { reason: 'New Project button not found' });
    }

    log('New Project button found', 'FlowContentScript', 'info');

    // 3. Click interaction
    newProjectBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await sleep(500 + Math.random() * 500);
    if (typeof hoverBeforeClick === 'function') await hoverBeforeClick(newProjectBtn, 300, 700);
    if (typeof thinkingPause === 'function') await thinkingPause(1500, 3000);
    if (typeof humanClick === 'function') await humanClick(newProjectBtn);

    console.log('[FlowContentScript] Button clicked, waiting for navigation...');

    // 4. Wait for navigation to /project/:id
    log('Waiting for navigation to project page...', 'FlowContentScript', 'info');
    
    // Simple navigation wait logic (Original Phase 2)
    await sleep(5000); // Initial wait
    
    // Transition strictly to FILL_IMAGES
    log('Transitioning to FILL_IMAGES', 'FlowContentScript', 'info');
    return transitionTo(FLOW_STATES.FILL_IMAGES);

  } catch (error) {
    log(`handleImageStartState error: ${error.message}`, 'FlowContentScript', 'error');
    return transitionTo(FLOW_STATES.ERROR, { reason: error.message });
  }
}

/**
 * START State Handler - VIDEO FLOW (NEW LOGIC)
 * Logic: Reuse Project? -> (Skip Click) -> Wait -> SWITCH_MODE
 */
async function handleVideoStartState(data) {
  log('START State [VIDEO]: Checking project reuse', 'FlowContentScript', 'info');

  try {
    // Check stop flag
    if (await checkStop()) return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });

    // 1. Handle Project Reuse
    if (data.reuseProject) {
       log('Reusing existing project, skipping New Project step', 'FlowContentScript', 'info');
       // Direct transition to video mode switching
       return transitionTo(FLOW_STATES.SWITCH_MODE);
    }

    // 2. New Project Flow (Same as Image but different destination)
    await randomMouseWander(2, 3);
    const newProjectBtn = await _findNewProjectButton();

    if (!newProjectBtn) {
       if (incrementRetry()) {
         await sleep(2000);
         return executeState(FLOW_STATES.START);
       }
       return transitionTo(FLOW_STATES.ERROR, { reason: 'New Project button not found' });
    }

    await humanClick(newProjectBtn);
    await sleep(5000); // Wait for navigation

    log('Transitioning to SWITCH_MODE', 'FlowContentScript', 'info');
    return transitionTo(FLOW_STATES.SWITCH_MODE);

  } catch (error) {
    log(`handleVideoStartState error: ${error.message}`, 'FlowContentScript', 'error');
    return transitionTo(FLOW_STATES.ERROR, { reason: error.message });
  }
}

// 🔧 NOTE: Old handleStartState logic removed in favor of strict Image/Video handlers

/**
 * FILL_IMAGES State Handler (Phase 2)
 * Upload character image and product image using "add button" pattern
 * Pattern: Click add button → Wait for input → Upload → Repeat for second image
 *
 * 🔧 FIX: Use state tracking to avoid double-upload on retry
 */
async function handleFillImagesState(data) {
  log('FILL_IMAGES State: Uploading images', 'FlowContentScript', 'info');

  // Check stop flag
  if (await checkStop()) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
  }

  const product = getCurrentProduct();
  if (!product) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'No product set' });
  }

  // 🔧 NEW: Get upload state to avoid double-upload
  const uploadedImages = getUploadedImages();
  log('Current upload state', 'FlowContentScript', 'debug', uploadedImages);

  log('Product details', 'FlowContentScript', 'debug', {
    id: product.id,
    name: product.name?.substring(0, 50),
    hasCharacterImage: !!product.characterImageUrl,
    hasProductImage: !!product.imageUrl,
    uploadedImages
  });

  // Random scroll before action
  await randomScroll();
  await sleep(500 + Math.random() * 1000);

  // ========================================
  // Upload Character Image (skip if already uploaded)
  // ========================================
  if (product.characterImageUrl && !uploadedImages.character) {
    log('Uploading character image...', 'FlowContentScript', 'info');

    try {
      // 🔧 FIX: Use index 0 - add buttons appear one at a time, not all at once
      await uploadImageViaAddButton(product.characterImageUrl, 'character', 0);

      // 🔧 NEW: Mark as uploaded
      uploadedImages.character = true;
      setUploadedImages(uploadedImages);

      log('Character image upload marked complete', 'FlowContentScript', 'info');
    } catch (error) {
      log(`Character image upload failed: ${error.message}`, 'FlowContentScript', 'error');
      if (incrementRetry()) {
        await sleep(2000);
        return executeState(FLOW_STATES.FILL_IMAGES);
      }
      return transitionTo(FLOW_STATES.ERROR, { reason: 'Character image upload failed' });
    }
  } else if (product.characterImageUrl && uploadedImages.character) {
    log('Character image already uploaded, skipping...', 'FlowContentScript', 'info');
  }

  // Random pause between uploads
  await sleep(1000 + Math.random() * 2000);

  // Random mouse wander
  await randomMouseWander(1, 2);

  // ========================================
  // 🔧 FIX: Poll for NEW add button after character upload
  // Button lifecycle: [add] → [loading] → [preview] + NEW [add]
  // After character upload, we must wait for the new add button to appear
  // ========================================
  if (product.imageUrl && !uploadedImages.product) {
    log('Waiting for new add button to appear after character upload...', 'FlowContentScript', 'debug');

    // Poll for new add button (max 6 seconds = 30 × 200ms)
    let newAddButtonFound = false;
    for (let i = 0; i < 30; i++) {
      await sleep(200);

      const addButtons = findAllAddButtons();
      const clickableButtons = addButtons.filter(btn => btn.offsetParent !== null);

      log(`Poll ${i + 1}/30: Found ${addButtons.length} add buttons, ${clickableButtons.length} clickable`, 'FlowContentScript', 'debug');

      if (clickableButtons.length > 0) {
        log('New add button detected after character upload', 'FlowContentScript', 'info');
        newAddButtonFound = true;
        break;
      }
    }

    if (!newAddButtonFound) {
      log('No new add button appeared after character upload (may still be loading)', 'FlowContentScript', 'warn');
      // Continue anyway - UI might be slower than expected
    }

    // ========================================
    // Upload Product Image (skip if already uploaded)
    // ========================================
    log('Uploading product image...', 'FlowContentScript', 'info');

    try {
      // 🔧 FIX: Use index 0 - after character upload, NEW add button appears (still index 0)
      await uploadImageViaAddButton(product.imageUrl, 'product', 0);

      // 🔧 NEW: Mark as uploaded
      uploadedImages.product = true;
      setUploadedImages(uploadedImages);

      log('Product image upload marked complete', 'FlowContentScript', 'info');
    } catch (error) {
      log(`Product image upload failed: ${error.message}`, 'FlowContentScript', 'error');
      if (incrementRetry()) {
        await sleep(2000);
        return executeState(FLOW_STATES.FILL_IMAGES);
      }
      return transitionTo(FLOW_STATES.ERROR, { reason: 'Product image upload failed' });
    }
  } else if (product.imageUrl && uploadedImages.product) {
    log('Product image already uploaded, skipping...', 'FlowContentScript', 'info');
  }

  // Final pause before next state
  await sleep(1000 + Math.random() * 1500);

  // Transition to FILL_PROMPT
  transitionTo(FLOW_STATES.FILL_PROMPT);
}

// ============================================================================
// PHASE 3 STATE HANDLERS - Prompt & Generate & Wait Result
// ============================================================================

/**
 * FILL_PROMPT State Handler (Phase 3)
 * Type/paste image prompt into textarea
 */
async function handleFillPromptState(data) {
  log('FILL_PROMPT State: Filling prompt', 'FlowContentScript', 'info');

  // Check stop flag
  if (await checkStop()) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
  }

  const product = getCurrentProduct();
  if (!product) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'No product set' });
  }

  if (!product.imagePrompt) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'No image prompt available' });
  }

  log('Prompt details', 'FlowContentScript', 'debug', {
    promptLength: product.imagePrompt.length,
    promptPreview: product.imagePrompt.substring(0, 100)
  });

  // Random mouse wander (simulate looking around)
  await randomMouseWander(2, 3);

  // Find prompt textarea
  const promptInput = await findElement(SELECTORS.promptInput, { timeout: 10000 });

  if (!promptInput) {
    log('Prompt textarea not found', 'FlowContentScript', 'error');
    if (incrementRetry()) {
      await sleep(2000);
      return executeState(FLOW_STATES.FILL_PROMPT);
    }
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Prompt textarea not found' });
  }

  log('Prompt textarea found', 'FlowContentScript', 'info');

  // Scroll to prompt (natural movement)
  promptInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await sleep(500 + Math.random() * 500);

  // Hover before typing
  await hoverBeforeClick(promptInput, 300, 600);

  // Thinking pause (simulate reading/reviewing)
  await thinkingPause(1000, 2500);

  // Focus the element
  promptInput.focus();

  // Type/paste prompt with human behavior (Phase 1: Using paste mode for instant typing)
  log('Pasting prompt (instant mode)...', 'FlowContentScript', 'debug');
  await humanTypePaste(promptInput, product.imagePrompt);

  // Wait for prompt to populate (shorter wait since paste is instant)
  await sleep(500 + Math.random() * 500);

  // Random scroll (simulate reviewing what was typed)
  await randomScroll();
  await sleep(500 + Math.random() * 1000);

  // Another thinking pause (reading the prompt again)
  await thinkingPause(800, 2000);

  // Transition to GENERATE
  transitionTo(FLOW_STATES.GENERATE);
}

/**
 * Helper: Find generate button using triple-bot pattern (class-based selector)
 * Source: triple-bot-reverse - uses specific class names from Google Flow DOM
 * @returns {HTMLElement|null} Generate button or null
 */
function _findGenerateButtonNearTextarea() {
  // 🔧 TRIPLE-BOT PATTERN: Use class-based selectors instead of distance
  // Container: sc-408537d4-1 eiHkev
  // Button: sc-c177465c-1 gdArnN sc-408537d4-2 gdXWm

  const selectors = [
    // Primary: Exact class match from triple-bot
    '.sc-408537d4-1 .sc-c177465c-1.sc-408537d4-2',
    // Fallback 1: Using partial class names
    '.sc-408537d4-1 button.sc-c177465c-1',
    // Fallback 2: By container class only
    '.eiHkev button:has(i.google-symbols)',
    // Fallback 3: Icon text match (supports both Image arrow and potentially Video icon)
    'button:has(i.google-symbols)',
    // Fallback 4: Video specific if different (e.g., "movie" or "play") - Generic broad match
    'button[aria-label*="Generate"]'
  ];

  let foundBtn = null;
  let usedSelector = null;

  for (const selector of selectors) {
    const btn = document.querySelector(selector);

    if (!btn) {
      log('Selector not found', 'FlowContentScript', 'debug', { selector });
      continue;
    }

    // Check icon text - must be 'arrow_forward' OR standard generate icons
    const icon = btn.querySelector('i.google-symbols, i.material-icons');
    const iconText = icon?.textContent || icon?.innerText || '';

    // Allow 'arrow_forward' (Image) or typical Video generation icons
    const validIcons = ['arrow_forward', 'movie', 'videocam', 'play_circle', 'auto_videocam', 'play_arrow'];
    const isValidIcon = validIcons.some(v => iconText.includes(v));

    if (!isValidIcon && !btn.getAttribute('aria-label')?.includes('Generate')) {
      log('Button found but wrong icon/label', 'FlowContentScript', 'debug', {
        selector,
        iconText,
        expected: validIcons.join('|')
      });
      continue;
    }

    // Check disabled state
    if (btn.disabled || btn.hasAttribute('disabled')) {
      log('Generate button is disabled', 'FlowContentScript', 'warn', {
        selector,
        disabled: btn.disabled
      });
      // Still return it, but warn
    }

    foundBtn = btn;
    usedSelector = selector;

    log('✅ Generate button found!', 'FlowContentScript', 'info', {
      selector: usedSelector,
      className: btn.className,
      disabled: btn.disabled || btn.hasAttribute('disabled'),
      iconText: iconText
    });

    break;
  }

  if (!foundBtn) {
    log('❌ No generate button found with any selector', 'FlowContentScript', 'error', {
      selectors
    });
  }

  return foundBtn;
}

/**
 * GENERATE State Handler (Phase 3)
 * Click generate button (arrow_forward icon)
 */
async function handleGenerateState(data) {
  log('GENERATE State: Clicking generate button', 'FlowContentScript', 'info');

  // Check stop flag
  if (await checkStop()) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
  }

  // Random mouse wander (simulate looking around for the button)
  await randomMouseWander(1, 2);

  // 🔧 FIX: Use scoped search - find generate button NEAR textarea only
  // This prevents clicking the video tab button which also has google-symbols icon
  let generateBtn = _findGenerateButtonNearTextarea();

  if (!generateBtn) {
    log('Generate button not found near textarea, trying global search...', 'FlowContentScript', 'warn');

    // Fallback: Try global search with iconText matching
    generateBtn = await findElement(SELECTORS.generateButton, {
      timeout: 5000,
      iconText: 'arrow_forward'
    });
  }

  if (!generateBtn) {
    log('Generate button not found', 'FlowContentScript', 'error');

    if (incrementRetry()) {
      await sleep(2000);
      return executeState(FLOW_STATES.GENERATE);
    }
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Generate button not found' });
  }

  await _clickGenerateButton(generateBtn);
}

/**
 * Helper: Click generate button with human behavior
 * @param {HTMLElement} button - Generate button element
 */
async function _clickGenerateButton(button) {
  log('Clicking generate button', 'FlowContentScript', 'info');

  // Scroll to button naturally
  button.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await sleep(500 + Math.random() * 500);

  // Hover before click (important for realism!)
  await hoverBeforeClick(button, 400, 800);

  // Thinking pause (simulate final decision-making)
  await thinkingPause(1500, 3500);

  // One more random scroll (moment of hesitation)
  await randomScroll();
  await sleep(300 + Math.random() * 500);

  // Click with human behavior
  await humanClick(button);

  // Wait for click to register
  await sleep(1000 + Math.random() * 1000);

  log('Generate button clicked, transitioning to WAIT_RESULT', 'FlowContentScript', 'info');

  // Transition to WAIT_RESULT
  transitionTo(FLOW_STATES.WAIT_RESULT);
}

/**
 * Helper: Validate that an image element is a valid generated result
 * Source: triple-bot reverse engineering + logs.md DOM analysis
 * @param {HTMLImageElement} img - Image element to validate
 * @returns {boolean} True if valid generated image
 */
function _isValidGeneratedImage(img) {
  if (!img) return false;

  // Get image attributes
  const src = img.src || img.currentSrc || img.getAttribute('src') || '';
  const alt = img.alt || '';
  const className = img.className || '';

  // Get image dimensions
  const width = img.naturalWidth || img.width || 0;
  const height = img.naturalHeight || img.height || 0;

  // Size filter: must be > 100px (triple-bot pattern)
  if (width < 100 || height < 100) {
    log('⚠️ Image too small, skipping', 'FlowContentScript', 'debug', { width, height });
    return false;
  }

  // 🔧 FIX 2025-01-01: Explicit Google logo check (before other checks)
  if (alt.toLowerCase().includes('google') && src.includes('logo')) {
    log('❌ Image is Google logo, skipping', 'FlowContentScript', 'debug', {
      alt: alt.substring(0, 30),
      src: src.substring(0, 50)
    });
    return false;
  }

  // Exclude: placeholder, data URLs, empty
  if (!src || src.includes('placeholder') || src.startsWith('data:')) {
    log('⚠️ Image is placeholder or data URL, skipping', 'FlowContentScript', 'debug', { src: src.substring(0, 50) });
    return false;
  }

  // Exclude: generic logo images (triple-bot pattern)
  if (src.toLowerCase().includes('logo') || alt.toLowerCase().includes('logo')) {
    log('❌ Image is logo, skipping', 'FlowContentScript', 'debug');
    return false;
  }

  // Success: valid image
  return true;
}

/**
 * Validate generated video (for Frames to Video mode)
 * Phase 3: Video-specific validation logic (URL-based, no size checks)
 * @param {HTMLVideoElement} video - Video element to validate
 * @returns {boolean} - True if valid generated video
 */
function _isValidGeneratedVideo(video) {
  if (!video) return false;

  // Type check: must be a VIDEO element
  if (video.tagName !== 'VIDEO') {
    log('⚠️ Element is not a video tag, skipping', 'FlowContentScript', 'debug');
    return false;
  }

  // Get video attributes
  const src = video.src || video.currentSrc || video.getAttribute('src') || '';
  const poster = video.poster || video.getAttribute('poster') || '';

  // Must have a src
  if (!src) {
    log('⚠️ Video has no src, skipping', 'FlowContentScript', 'debug');
    return false;
  }

  // Exclude: blob URLs (temporary/preview only)
  if (src.startsWith('blob:')) {
    log('⚠️ Video is blob URL (temporary), skipping', 'FlowContentScript', 'debug');
    return false;
  }

  // Primary validation: Google Flow video storage URL
  if (src.includes('storage.googleapis.com/ai-sandbox-videofx/video')) {
    log('✅ Valid generated video found (Google Flow storage)', 'FlowContentScript', 'info', {
      src: src.substring(0, 80)
    });
    return true;
  }

  // Fallback: Any Google storage video with a poster (high confidence)
  if (src.includes('storage.googleapis.com') && poster) {
    log('✅ Valid generated video found (Google storage + poster)', 'FlowContentScript', 'info', {
      src: src.substring(0, 80)
    });
    return true;
  }

  // Reject: doesn't match expected patterns
  log('⚠️ Video does not match expected URL patterns, skipping', 'FlowContentScript', 'debug', {
    src: src.substring(0, 80)
  });
  return false;
}

/**
 * Validate generated video (for Frames to Video mode)
 * Phase 3: Video-specific validation logic (URL-based, no size checks)
 * @param {HTMLVideoElement} video - Video element to validate
 * @returns {boolean} - True if valid generated video
 */
function _isValidGeneratedVideo(video) {
  if (!video) return false;

  // Type check: must be a VIDEO element
  if (video.tagName !== 'VIDEO') {
    log('⚠️ Element is not a video tag, skipping', 'FlowContentScript', 'debug');
    return false;
  }

  // Get video attributes
  const src = video.src || video.currentSrc || video.getAttribute('src') || '';
  const poster = video.poster || video.getAttribute('poster') || '';

  // Must have a src
  if (!src) {
    log('⚠️ Video has no src, skipping', 'FlowContentScript', 'debug');
    return false;
  }

  // Exclude: blob URLs (temporary/preview only)
  if (src.startsWith('blob:')) {
    log('⚠️ Video is blob URL (temporary), skipping', 'FlowContentScript', 'debug');
    return false;
  }

  // Primary validation: Google Flow video storage URL
  if (src.includes('storage.googleapis.com/ai-sandbox-videofx/video')) {
    log('✅ Valid generated video found (Google Flow storage)', 'FlowContentScript', 'info', {
      src: src.substring(0, 80)
    });
    return true;
  }

  // Fallback: Any Google storage video with a poster (high confidence)
  if (src.includes('storage.googleapis.com') && poster) {
    log('✅ Valid generated video found (Google storage + poster)', 'FlowContentScript', 'info', {
      src: src.substring(0, 80)
    });
    return true;
  }

  // Reject: doesn't match expected patterns
  log('⚠️ Video does not match expected URL patterns, skipping', 'FlowContentScript', 'debug', {
    src: src.substring(0, 80)
  });
  return false;

  // 🔧 FIX 2025-01-01: Accept if alt starts with "Flow Image:" (from logs.md)
  if (alt.startsWith('Flow Image:')) {
    log('✅ Valid generated image (alt pattern)', 'FlowContentScript', 'info', {
      alt: alt.substring(0, 50) + '...',
      width,
      height
    });
    return true;
  }

  // 🔧 FIX 2025-01-01: Accept if src is from storage.googleapis.com/ai-sandbox-videofx
  if (src.includes('storage.googleapis.com/ai-sandbox-videofx')) {
    log('✅ Valid generated image (src pattern)', 'FlowContentScript', 'info', {
      src: src.substring(0, 100) + '...',
      width,
      height
    });
    return true;
  }

  // Size-based validation: larger images are more likely to be generated results
  if (width > 200 && height > 200) {
    log('✅ Valid generated image (size-based)', 'FlowContentScript', 'info', {
      src: src.substring(0, 100),
      width,
      height
    });
    return true;
  }

  // Default: skip
  log('⚠️ Image not recognized as generated result, skipping', 'FlowContentScript', 'debug', {
    alt: alt.substring(0, 30),
    src: src.substring(0, 50),
    width,
    height
  });
  return false;
}

/**
 * WAIT_RESULT State Handler (Phase 3)
 * Poll for generated image and extract URL
 * WITH RATE LIMIT RETRY LOGIC (Error 253)
 */
async function handleWaitResultState(data) {
  log('WAIT_RESULT State: Waiting for image generation', 'FlowContentScript', 'info');

  // 🔧 RATE LIMIT: Add retry state for error 253
  let rateLimitRetries = 0;
  const MAX_RATE_LIMIT_RETRIES = 3;
  const RATE_LIMIT_BACKOFF_BASE = 30000; // 30 seconds base backoff

  const startTime = Date.now();
  const timeout = 180000; // 180 seconds (3 min) max - matched with triple-bot
  const pollInterval = 5000; // Check every 5 seconds - matched with triple-bot

  // 🔧 KEEP-ALIVE: Send heartbeat to background script
  const keepAliveInterval = setInterval(() => {
    try {
        chrome.runtime.sendMessage({ action: 'PING', source: 'FlowContentScript' })
            .catch(() => {}); // Ignore errors if background is restarting
    } catch (e) { /* ignore */ }
  }, 20000); // Every 20s

  // Initial wait (generation takes time to start)
  await sleep(3000);

  try {
      while (Date.now() - startTime < timeout) {
        // Check stop flag
        if (await checkStop()) {
          return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
        }

        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        log(`Polling for generated result... (${elapsed}s)`, 'FlowContentScript', 'debug');

        // Check for loading indicator first
        const loadingIndicator = await findElement(SELECTORS.loadingIndicator, { timeout: 500, visible: false });

        // 🎥 PHASE 2: Mode-based routing (Separation of Concerns)
        const mode = getCurrentMode(); // Get current mode from state machine

        if (mode === 'video') {
          // ====== VIDEO PATH ======
          log('Video mode: Polling for generated video...', 'FlowContentScript', 'debug');
          
          // Try to find the generated video
          const resultVideo = await findElement(SELECTORS.generatedVideo, { timeout: 1000, visible: false });

          if (resultVideo) {
            if (_isValidGeneratedVideo(resultVideo)) {
              const src = resultVideo.src || resultVideo.currentSrc || resultVideo.getAttribute('src');

              log('✅ Generated video found!', 'FlowContentScript', 'info', {
                videoUrl: src.substring(0, 100),
                selector: src.includes('/video/') ? 'video storage URL' : 'fallback'
              });

              // Success! Extract URLs and send to background
              const flowProjectUrl = window.location.href;
              const generatedVideoUrl = src;

              // Get current product
              const product = getCurrentProduct();

              log('Sending video result to background', 'FlowContentScript', 'info', {
                productId: product?.id,
                flowProjectUrl,
                generatedVideoUrl: generatedVideoUrl.substring(0, 100)
              });

              // Small celebration pause (human would look at result)
              await sleep(1500 + Math.random() * 2000);

              log('Transitioning to COMPLETED with video URLs', 'FlowContentScript', 'info', {
                productId: product?.id,
                productName: product?.name?.substring(0, 30),
                flowProjectUrl: flowProjectUrl?.substring(0, 50),
                generatedVideoUrl: generatedVideoUrl?.substring(0, 50)
              });

              // Clear keep-alive interval
              clearInterval(keepAliveInterval);

              // Transition to COMPLETED
              return transitionTo(FLOW_STATES.COMPLETED, {
                flowProjectUrl,
                generatedVideoUrl
              });
            } else {
              // Video found but invalid - log for debugging
              const src = resultVideo.src || resultVideo.currentSrc || resultVideo.getAttribute('src') || '';
              log('⚠️ Video found but validation failed', 'FlowContentScript', 'debug', {
                src: src.substring(0, 80)
              });
            }
          }
        } else {
          // ====== IMAGE PATH (UNCHANGED) ======
          log('Image mode: Polling for generated image...', 'FlowContentScript', 'debug');
          
          // Try to find the generated image
          const resultImg = await findElement(SELECTORS.generatedImage, { timeout: 1000, visible: false });


    // 🔧 TRIPLE-BOT: Validate image with size filtering + exclusions
    if (resultImg) {
      if (_isValidGeneratedImage(resultImg)) {
        const src = resultImg.src || resultImg.currentSrc || resultImg.getAttribute('src');

        log('✅ Generated image found!', 'FlowContentScript', 'info', {
          imageUrl: src.substring(0, 100),
          selector: resultImg.alt?.startsWith('Flow Image:') ? 'alt^="Flow Image:"' :
                   src.includes('storage.googleapis.com/ai-sandbox-videofx') ? 'src pattern' :
                   'fallback'
        });

        // Success! Extract URLs and send to background
        const flowProjectUrl = window.location.href;
        const generatedImageUrl = src;

        // Get current product
        const product = getCurrentProduct();

        log('Sending result to background', 'FlowContentScript', 'info', {
          productId: product?.id,
          flowProjectUrl,
          generatedImageUrl: generatedImageUrl.substring(0, 100)
        });

        // Small celebration pause (human would look at result)
        await sleep(1500 + Math.random() * 2000);

        // 🔧 FIX 2025-01-05: Add debug logging before COMPLETED transition
        log('Transitioning to COMPLETED with URLs', 'FlowContentScript', 'info', {
          productId: product?.id,
          productName: product?.name?.substring(0, 30),
          flowProjectUrl: flowProjectUrl?.substring(0, 50),
          generatedImageUrl: generatedImageUrl?.substring(0, 50)
        });

        // Transition to COMPLETED
        // FLOW_PROJECT_COMPLETED message will be sent by handleCompletedState()
        return transitionTo(FLOW_STATES.COMPLETED, {
          flowProjectUrl,
          generatedImageUrl
        });
      } else {
        // 🔧 FIX 2025-01-01: Image found but invalid - log for debugging
        const src = resultImg.src || resultImg.currentSrc || resultImg.getAttribute('src') || '';
        const alt = resultImg.alt || '';
        const width = resultImg.naturalWidth || resultImg.width || 0;
        const height = resultImg.naturalHeight || resultImg.height || 0;

        log('⚠️ Image found but validation failed', 'FlowContentScript', 'debug', {
          src: src.substring(0, 80),
          alt: alt.substring(0, 50),
          width,
          height,
          className: resultImg.className || ''
        });
      }
    }
  } // End of IMAGE PATH

    // 🔧 RATE LIMIT: Check for error 253 (quota exceeded)
    const errorElements = await findElements([
      '.error',
      '[class*="error"]',
      '[role="alert"]',
      '.error-message'
    ]);

    for (const errorEl of errorElements) {
      if (errorEl.offsetParent !== null && errorEl.textContent.trim() !== '') {
        const errorText = errorEl.textContent;

        log('Error message found on page', 'FlowContentScript', 'error', {
          errorText: errorText.substring(0, 200)
        });

        // 🔧 RATE LIMIT: Check for error 253 or quota exceeded
        if (errorText.includes('253') ||
            errorText.toLowerCase().includes('quota') ||
            errorText.toLowerCase().includes('exceeds the quota limit') ||
            errorText.toLowerCase().includes('rate limit')) {

          log('Rate limit detected (Error 253)!', 'FlowContentScript', 'warn', {
            retryCount: rateLimitRetries,
            maxRetries: MAX_RATE_LIMIT_RETRIES
          });

          if (rateLimitRetries < MAX_RATE_LIMIT_RETRIES) {
            // Exponential backoff: 30s, 60s, 120s
            const backoffTime = RATE_LIMIT_BACKOFF_BASE * Math.pow(2, rateLimitRetries);
            rateLimitRetries++;

            log(`Rate limit retry ${rateLimitRetries}/${MAX_RATE_LIMIT_RETRIES}. Waiting ${backoffTime / 1000}s before retry...`, 'FlowContentScript', 'warn');

            // Wait for backoff period
            await sleep(backoffTime);

            // Try clicking generate again
            log('Retrying generation after rate limit cooldown...', 'FlowContentScript', 'debug');
            const generateBtn = await findElement(SELECTORS.generateButton, { timeout: 5000 });

            if (generateBtn) {
              await humanClick(generateBtn);
              await sleep(3000);
              // Continue polling (reset timeout a bit)
              continue;
            } else {
              log('Generate button not found for retry', 'FlowContentScript', 'error');
              return transitionTo(FLOW_STATES.ERROR, {
                reason: 'Rate limit: Could not retry',
                error: 'Error 253 - Quota exceeded'
              });
            }
          } else {
            log('Max rate limit retries reached', 'FlowContentScript', 'error');
            return transitionTo(FLOW_STATES.ERROR, {
              reason: 'Rate limit: Max retries exceeded',
              error: 'Error 253 - Quota exceeded (tried ' + MAX_RATE_LIMIT_RETRIES + ' times)'
            });
          }
        } else {
          // Non-rate-limit error, fail immediately
          return transitionTo(FLOW_STATES.ERROR, {
            reason: 'Generation error on page',
            error: errorEl.textContent
          });
        }
      }
    }

    // Wait before polling again
    await sleep(pollInterval);
  } // End while
  } finally {
    clearInterval(keepAliveInterval);
  }

  // Timeout
  log('Image generation timeout (>90s)', 'FlowContentScript', 'error');
  transitionTo(FLOW_STATES.ERROR, { reason: 'Image generation timeout' });
}

/**
 * Phase 4: Handle messages from background script
 * Unified listener for PING and Automation commands
 */
if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const action = message?.action;
    log(`Received message: ${action}`, 'FlowContentScript', 'info', { message });

    switch (action) {
      case 'PING':
        console.log('[FlowContentScript] PING received, sending PONG');
        sendResponse({
          pong: true,
          timestamp: Date.now()
        });
        return true;

      case 'START_FLOW_PROJECT':
        log('Received START_FLOW_PROJECT message', 'FlowContentScript', 'info');
        if (typeof initializeStateMachine === 'function') {
          // Pass the entire message including mode flag and reuse flag
          initializeStateMachine(message.product, message.mode, message.reuseProject);
          sendResponse({ success: true });
        } else {
          log('initializeStateMachine not found!', 'FlowContentScript', 'error');
          sendResponse({ success: false, error: 'State machine not initialized' });
        }
        return true;

      case 'STOP_FLOW_AUTOMATION':
        log('Received STOP_FLOW_AUTOMATION message', 'FlowContentScript', 'info');
        if (typeof transitionTo === 'function') {
          transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested by user' });
          sendResponse({ success: true });
        }
        return true;

      case 'GET_FLOW_STATE':
        if (typeof getCurrentState === 'function') {
          sendResponse({
            state: getCurrentState(),
            productId: typeof getCurrentProduct === 'function' ? getCurrentProduct()?.id : null
          });
        }
        return true;

      default:
        log(`Unknown action: ${action}`, 'FlowContentScript', 'warn');
        return false;
    }
  });

  console.log('[FlowContentScript] Unified message listener registered');
}

// ============================================================================
// EXPORT / ATTACH TO STATE MACHINE
// ============================================================================

// Override skeleton handlers with actual implementations
if (typeof window !== 'undefined') {
  // Store original handlers
  window._originalHandleStartState = window.handleStartState;
  window._originalHandleFillImagesState = window.handleFillImagesState;
  window._originalHandleFillPromptState = window.handleFillPromptState;
  window._originalHandleGenerateState = window.handleGenerateState;
  window._originalHandleWaitResultState = window.handleWaitResultState;

  // Replace with implementations
  window.handleStartState = handleStartState;
  window.handleFillImagesState = handleFillImagesState;
  window.handleFillPromptState = handleFillPromptState;
  window.handleGenerateState = handleGenerateState;
  window.handleWaitResultState = handleWaitResultState;

  log('Phase 2 & 3 handlers loaded', 'FlowContentScript', 'info');
}

// Export for use in other modules
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    findElement,
    findElements,
    uploadImage,
    waitForElement,
    findAllAddButtons,
    findAddButtonByIndex,
    clickAddButtonAndWait,
    uploadImageViaAddButton,
    clickCropAndSave,
    // 🔧 NEW: Image conversion helpers
    _base64ToFile,
    _fetchAndConvertImage,
    _uploadFileToInput,
    configureSettings,
    handleStartState,
    handleFillImagesState,
    handleFillPromptState,
    handleGenerateState,
    handleWaitResultState
  };
}
