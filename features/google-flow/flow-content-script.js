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
    'textarea#PINHOLE_TEXT_AREA_ELEMENT_ID',  // ← REAL ID (PRIMARY - ANCHOR)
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
    'button:has(i.google-symbols)',
    'i.google-symbols',
    'button:has(i.material-icons)', // Added material-icons support
    'i.material-icons',
    'button.sc-d02e9a37-1',
    'button'
  ],

  // Tune icon (for settings)
  // Source: google-flow-structure.md line 5
  tuneIcon: [
    'button:has(i)',  // Button with icon
    'i.google-symbols',
    'i.material-icons',
    'i.material-icons-outlined', // Added from Probe Discovery
    '[aria-haspopup="dialog"]'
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
// PROXIMITY LOGIC (v4.4 Enhancement)
// ============================================================================

/**
 * Find element physically closest to an Anchor element (Vertical Distance)
 * Used to distinguish identically named buttons (e.g., Tune vs Header Settings)
 * 
 * @param {string|string[]} targetSelectors - Selector(s) for the candidates
 * @param {string} anchorSelector - Selector for the anchor (e.g., textarea#PINHOLE...)
 * @param {Object} options - { textMatch, iconText }
 */
async function findElementNear(targetSelectors, anchorSelector, options = {}) {
  const { textMatch, iconText, timeout = 5000 } = options;
  const startTime = Date.now();

  log(`findElementNear: Finding target near ${anchorSelector}`, 'FlowContentScript', 'debug');

  while (Date.now() - startTime < timeout) {
    // 1. Find Anchor
    const anchor = document.querySelector(anchorSelector);
    if (!anchor) {
      log('Anchor not found, retrying...', 'FlowContentScript', 'debug');
      await sleep(500);
      continue;
    }
    
    const anchorRect = anchor.getBoundingClientRect();
    const anchorCenterY = anchorRect.top + (anchorRect.height / 2);

    // 2. Find Candidates
    let candidates = [];
    if (typeof targetSelectors === 'string') targetSelectors = [targetSelectors];
    
    // Collect all candidates matching ANY selector (manual flatMap)
    targetSelectors.forEach(sel => {
       const els = Array.from(document.querySelectorAll(sel));
       candidates = candidates.concat(els);
    });

    // Filter by text/icon if needed
    if (textMatch || iconText) {
      candidates = candidates.filter(el => {
        let match = false;
        // Text Match
        if (textMatch && el.textContent.toLowerCase().includes(textMatch.toLowerCase())) match = true;
        // Icon Match (innerText of i tag)
        if (iconText) {
            const hasIcon = Array.from(el.querySelectorAll('i, span.material-icons, span.google-symbols, i.material-icons, i.google-symbols')).some(i => 
                i.textContent.toLowerCase().includes(iconText.toLowerCase())
            );
            if(hasIcon) match = true;
            // Also check self if it is an icon
            if((el.tagName === 'I' || el.tagName === 'SPAN') && el.textContent.toLowerCase().includes(iconText.toLowerCase())) match = true;
        }
        return match;
      });
    }

    // 3. Score by Proximity (Min Distance)
    let bestCandidate = null;
    let minDistance = Infinity;

    candidates.forEach(cand => {
      // Exclude invisible
      const rect = cand.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      // Exclude Header/Top-bar explicitly (Safety Net)
      if (rect.top < 50) return; // Header is usually top 0-60px

      const dist = Math.abs(rect.top - anchorRect.top); // Vertical distance specific
      
      if (dist < minDistance) {
        minDistance = dist;
        bestCandidate = cand;
      }
    });

    if (bestCandidate) {
      log(`Found closest element (Distance: ${minDistance}px)`, 'FlowContentScript', 'info', {
        tag: bestCandidate.tagName,
        text: bestCandidate.textContent.substring(0,20),
        y: bestCandidate.getBoundingClientRect().top
      });
      return bestCandidate;
    }

    await sleep(500);
  }

  log('findElementNear: Failed to find target', 'FlowContentScript', 'warn');
  return null;
}

// ============================================================================
// STATE TRACKING - Track upload progress across retries
// ============================================================================

/**
 * Get uploaded images state from sessionStorage
 * @returns {Object} { character: boolean, product: boolean }
 */
function getUploadedImages() {
  try {
    const stored = sessionStorage.getItem(window.FlowSchema.STORAGE_KEYS.BASE_UPLOAD);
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
    sessionStorage.setItem(window.FlowSchema.STORAGE_KEYS.BASE_UPLOAD, JSON.stringify(state));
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
    sessionStorage.removeItem(window.FlowSchema.STORAGE_KEYS.BASE_UPLOAD);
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
 * @param {number|HTMLElement} indexOrElement - Index of add button OR the button element itself
 * @returns {Promise<HTMLInputElement>} File input element
 */
async function clickAddButtonAndWait(indexOrElement) {
  let btn;
  let indexForLog = 'unknown';

  if (typeof indexOrElement === 'number') {
    indexForLog = indexOrElement;
    log(`Clicking add button at index ${indexForLog}`, 'FlowContentScript', 'info');
    btn = findAddButtonByIndex(indexOrElement);
    if (!btn) {
      throw new Error(`Add button at index ${indexForLog} not found`);
    }
  } else {
    // Treat as HTMLElement
    btn = indexOrElement;
    indexForLog = '[Targeted Element]';
    log('Clicking targeted add button element', 'FlowContentScript', 'info');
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
  // 🔧 FIX: Smart polling that checks for inputs associated with THIS button if possible
  for (let i = 0; i < 25; i++) {
    await sleep(200);

    // Find all file inputs
    const fileInputs = document.querySelectorAll('input[type="file"]');
    
    // Log occasionally to help debug
    if (i % 5 === 0) {
      log(`Polling for file input... Found ${fileInputs.length} total inputs`, 'FlowContentScript', 'debug');
    }

    // If we passed an index, use it. If we passed an element, we assume it's the latest one or try to match position.
    // However, Google Flow usually creates a hidden input at the end of body or inside the button.
    
    if (typeof indexOrElement === 'number') {
        if (fileInputs.length > indexOrElement) {
            log(`File input appeared at index ${indexOrElement}`, 'FlowContentScript', 'debug');
            return fileInputs[indexOrElement];
        }
    } else {
        // Targeted element strategy:
        // 1. Check inside button again
        const inputInBtn = btn.querySelector('input[type="file"]');
        if (inputInBtn) return inputInBtn;
        
        // 2. Return the LAST input found (most recently added)
        if (fileInputs.length > 0) {
            // Determine which one is new? Hard to say without tracking.
            // For now, assume the last one is the one we want if we clicked just now
            // But usually Google Flow has inputs persist.
            
            // Fallback: Use logic similar to index 0 if it's the only one triggered
            return fileInputs[fileInputs.length - 1]; 
        }
    }
    
    // Fallback: If we have ANY file input and we've waited a bit, maybe it's the one?
    // In some modes, the index might not match if there are hidden inputs elsewhere
    if (i > 15 && fileInputs.length > 0) { // Increased wait for fallback
      log(`Timeout approaching, falling back to LAST file input (total: ${fileInputs.length})`, 'FlowContentScript', 'warn');
      return fileInputs[fileInputs.length - 1];
    }
  }

  throw new Error(`File input did not appear after clicking add button. Found ${document.querySelectorAll('input[type="file"]').length} inputs total.`);
}

/**
 * Upload รูปผ่านปุ่ม add (เต็ม flow)
 * 🔧 REFACTORED: Support both base64 data URLs and external image URLs
 *
 * @param {string} imageUrlOrData - Base64 data URL OR external image URL
 * @param {string} type - Image type ('character' or 'product')
 * @param {number|HTMLElement} addIndexOrElement - Index of add button (0 = character, 1 = product) OR Element
 */
async function uploadImageViaAddButton(imageUrlOrData, type, addIndexOrElement) {
  log(`Uploading ${type} image via add button`, 'FlowContentScript', 'info', {
    target: typeof addIndexOrElement === 'number' ? `index ${addIndexOrElement}` : 'element',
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
  const fileInput = await clickAddButtonAndWait(addIndexOrElement);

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
 * Configure Google Flow settings (Refactored v4.4 - Identity + Proximity)
 * - Tune Button: Locate by IDENTITY (aria-haspopup="dialog" + "tune"/"settings" text)
 * - ANCHOR: Uses #PINHOLE_TEXT_AREA_ELEMENT_ID as a gravitational center
 * - FILTER: Strictly filters out Header buttons
 * - PROXIMITY: Picks the candidate closest to the Prompt Textarea
 *
 * @returns {Promise<boolean>} true สำเร็จ, false ไม่สำเร็จ
 */
async function configureSettings() {
  log('Configuring Google Flow settings (v4.4 Identity + Proximity)...', 'FlowContentScript', 'info');

  try {
    // Wait for stabilization
    await sleep(3000);
    await randomMouseWander(1, 2);

    // ========================================
    // Step 0: Anchor to Textarea (Gravity Well)
    // ========================================
    const promptTextarea = document.getElementById('PINHOLE_TEXT_AREA_ELEMENT_ID');
    let anchorY = 0;
    
    if (promptTextarea) {
        const rect = promptTextarea.getBoundingClientRect();
        anchorY = rect.top + (rect.height / 2); // Center of textarea
        log(`⚓ Anchor Textarea found at Y=${Math.round(anchorY)}`, 'FlowContentScript', 'debug');
    } else {
        log('⚠️ Anchor Textarea (#PINHOLE_TEXT_AREA_ELEMENT_ID) NOT found. Falling back to pure Identity.', 'FlowContentScript', 'warn');
    }

    // ========================================
    // Step 1: Click tune icon (Identity + Proximity)
    // ========================================
    log('Step 1: finding tune icon by Identity + Proximity...', 'FlowContentScript', 'debug');

    // Strategy: Find all buttons that open a dialog
    // This filters out 90% of the page
    const candidates = Array.from(document.querySelectorAll('button[aria-haspopup="dialog"], [role="button"][aria-haspopup="dialog"]'));
    
    log(`Found ${candidates.length} candidates with aria-haspopup="dialog"`, 'FlowContentScript', 'debug');

    let bestCandidate = null;
    let minDistance = Infinity;

    for (const btn of candidates) {
        // 🛡️ EXCLUSION 1: Skip Header buttons (The "Edit Project" Trap)
        if (btn.closest('header')) {
            log('Skipping candidate inside <header> (Edit Project button)', 'FlowContentScript', 'debug');
            continue;
        }

        // Get full text content including hidden spans and icon ligatures
        const rawText = btn.textContent || '';
        const lowerText = rawText.toLowerCase();

        // 🔍 IDENTITY CHECK:
        // 1. Must contain "tune" (Material Icon ligature) OR "settings" (A11y Label)
        // 2. Must NOT contain "veo" or "imagen" (Status buttons next to it)
        // 3. Must NOT contain "aspect" (Ratio button)
        
        const isTune = lowerText.includes('tune') || lowerText.includes('settings');
        const isModel = lowerText.includes('veo') || lowerText.includes('imagen');
        const isRatio = lowerText.includes('aspect') || lowerText.includes('9:16') || lowerText.includes('16:9');

        if (isTune && !isModel && !isRatio) {
            // 📏 PROXIMITY CHECK:
            // Calculate distance to Anchor Textarea
            let distance = 0;
            if (promptTextarea) {
                const btnRect = btn.getBoundingClientRect();
                const btnY = btnRect.top + (btnRect.height / 2);
                distance = Math.abs(btnY - anchorY);
            }

            log(`Candidate found: "${rawText.substring(0, 15)}...". Distance to Anchor: ${Math.round(distance)}px`, 'FlowContentScript', 'debug');

            // Logic: Pick the closest one
            if (distance < minDistance) {
                minDistance = distance;
                bestCandidate = btn;
            }
        }
    }

    if (!bestCandidate) {
        log('❌ Tune icon NOT found by Identity + Proximity check. Aborting.', 'FlowContentScript', 'warn');
        // Fallback or retry could happen here, but better to fail safe than misclick
        return false;
    }

    log(`🎯 Target Locked: Tune/Settings button. Distance: ${Math.round(minDistance)}px`, 'FlowContentScript', 'info');
    log('Clicking target...', 'FlowContentScript', 'info');
    await humanClick(bestCandidate);
    
    // ========================================
    // Step 2: Wait for Popover & Scope Context
    // ========================================
    log('Waiting for Settings Popover...', 'FlowContentScript', 'debug');
    await sleep(2000); // Wait for Radix animation
    
    // 🔧 CRITICAL: Scope all subsequent searches to this dialog ONLY
    const popover = document.querySelector('div[role="dialog"][data-state="open"], div.PopoverContent');
    
    if (!popover) {
        log('Settings popover did not appear (or not found), aborting config', 'FlowContentScript', 'error');
        return false;
    }
    
    log('Popover found! Scoping search context.', 'FlowContentScript', 'info');

    // Helper to find button INSIDE popover by label text
    const findButtonInPopover = (labelText) => {
        const allButtons = Array.from(popover.querySelectorAll('button'));
        // Relaxed match for case insensitivity
        return allButtons.find(btn => btn.textContent?.toLowerCase().includes(labelText.toLowerCase()));
    };

    // ========================================
    // Step 3: Model Selection (Veo 3.1)
    // ========================================
    log('Configuring Model...', 'FlowContentScript', 'debug');
    // Note: The button label inside the popover is usually just "Model" or the current value
    // We look for the row/button that controls the model
    let modelBtn = findButtonInPopover('Model');
    // If not found by 'Model', try finding the button that says 'Veo' or 'Imagen' (current value)
    if (!modelBtn) modelBtn = findButtonInPopover('Veo');
    if (!modelBtn) modelBtn = findButtonInPopover('Imagen');
    
    if (modelBtn) {
        // Optimization: Check if already correct
        if (modelBtn.textContent.includes('Veo 3.1')) {
            log('Model is already Veo 3.1, skipping click', 'FlowContentScript', 'info');
        } else {
            log('Opening Model menu...', 'FlowContentScript', 'debug');
            await humanClick(modelBtn);
            await sleep(1000);
            
            // Select Veo 3.1 from list (Global listbox usually attaches to body in Radix)
            const options = document.querySelectorAll('[role="option"], [role="menuitem"]');
            for (const opt of options) {
                if (opt.textContent.includes('Veo') && (opt.textContent.includes('3.1') || opt.textContent.includes('Quality'))) {
                    log('Selecting Veo 3.1...', 'FlowContentScript', 'info');
                    await humanClick(opt);
                    await sleep(800);
                    break;
                }
            }
        }
    } else {
        log('Model button not found in popover', 'FlowContentScript', 'warn');
    }

    await thinkingPause(500, 1000);

    // ========================================
    // Step 4: Aspect Ratio (Portrait)
    // ========================================
    log('Configuring Aspect Ratio...', 'FlowContentScript', 'debug');
    const ratioBtn = findButtonInPopover('Aspect Ratio'); // Match exact label from DOM analysis

    if (ratioBtn) {
         if (ratioBtn.textContent.includes('9:16')) {
             log('Aspect Ratio is already 9:16, skipping', 'FlowContentScript', 'info');
         } else {
             await humanClick(ratioBtn);
             await sleep(800);
             
             // Poll options
             const options = document.querySelectorAll('[role="option"]');
             for (const opt of options) {
                 if (opt.textContent.includes('9:16') || opt.textContent.includes('Portrait')) {
                     log('Selecting Portrait (9:16)...', 'FlowContentScript', 'info');
                     await humanClick(opt);
                     await sleep(600);
                     break;
                 }
             }
         }
    } else {
        log('Aspect Ratio button not found in popover', 'FlowContentScript', 'warn');
    }

    await thinkingPause(500, 1000);

    // ========================================
    // Step 5: Output (1)
    // ========================================
    log('Configuring Outputs...', 'FlowContentScript', 'debug');
    const outputBtn = findButtonInPopover('Outputs per prompt'); // Match exact label

    if (outputBtn) {
         if (outputBtn.textContent.includes('1') && !outputBtn.textContent.includes('2') && !outputBtn.textContent.includes('4')) {
             // Basic check: if it contains '1' and doesn't look like '10' etc. Usually '1' is standalone or part of span
             log('Output potentially already 1', 'FlowContentScript', 'debug');
             // Proceed to click to be safe, or skip if confident. Let's force it for now to be safe.
         }
         
         await humanClick(outputBtn);
         await sleep(800);
         
         const options = document.querySelectorAll('[role="option"]');
         // Usually first option is 1
         if (options.length > 0) {
             const opt1 = Array.from(options).find(o => o.textContent.trim() === '1');
             if (opt1) {
                 log('Selecting Output: 1...', 'FlowContentScript', 'info');
                 await humanClick(opt1);
                 await sleep(600);
             }
         }
    }

    log('Settings configuration completed (v4.3)', 'FlowContentScript', 'info');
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
// STATE HANDLERS (STRICT SEPARATION)
// ============================================================================
// NOTE: Image and Video START handlers have been moved to respective Services
// handleImageStartState() -> ImageService.handleImageStartState()
// handleVideoStartState() -> VideoService.handleVideoStartState()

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
            // Use VideoService validation
            if (window.VideoService && window.VideoService.isValidGeneratedVideo(resultVideo)) {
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
// ENTRY POINT - Route START state to Image or Video Service
// ============================================================================

/**
 * Entry Point Router - Routes START state to Image or Video
 * This function decides which path to take based on currentMode
 * 
 * @param {Object} data - State data including mode
 */
async function handleStartState(data) {
  log('handleStartState called with mode:', 'FlowContentScript', 'info', { mode: data?.mode });
  
  // This will be called by State Machine for START state
  // It routes to appropriate service based on mode
  if (data?.mode === 'video') {
    // Video service handles video-specific START
    if (window.VideoService?.handleVideoStart) {
      return await window.VideoService.handleVideoStart(data);
    } else {
      throw new Error('VideoService.handleVideoStart not available');
    }
  } else {
    // Image service handles both image and default START
    if (window.ImageService?.handleImageStart) {
      return await window.ImageService.handleImageStart(data);
    } else {
      throw new Error('ImageService.handleImageStart not available');
    }
  }
}

/**
 * UNIFIED MODE ENFORCEMENT (Simple + Robust)
 * Checks current mode (URL + DOM) and switches if necessary.
 *
 * Strategies:
 * 1. Detection: Check URL params vs DOM state
 * 2. Soft Switch: Click tab button (human-like)
 * 3. Hard Switch: Reload page with correct params
 *
 * @param {string} targetMode - 'image' or 'video'
 */
async function ensureAppMode(targetMode) {
  log(`Ensuring App Mode: ${targetMode}`, 'FlowContentScript', 'info');

  const url = window.location.href;
  const isVideoUrl = url.includes('mode=video');

  // Step 1: DOM Detection (The Truth)
  // Note: We use querySelectorAll because these elements might appear dynamically
  const tabs = Array.from(document.querySelectorAll('button[role="radio"]'));
  const videosTab = tabs.find(el => el.textContent.includes('Videos'));
  const imagesTab = tabs.find(el => el.textContent.includes('Images'));

  let isVideoActive = false;
  let isImageActive = false;
  
  if (videosTab) {
      isVideoActive = videosTab.getAttribute('data-state') === 'on' ||
                      videosTab.getAttribute('aria-checked') === 'true';
  }
  if (imagesTab) {
      isImageActive = imagesTab.getAttribute('data-state') === 'on' ||
                      imagesTab.getAttribute('aria-checked') === 'true';
  }

  // Determine current effective mode logic
  let currentMode = 'unknown';
  if (videosTab && imagesTab) {
      if (isVideoActive) currentMode = 'video';
      else if (isImageActive) currentMode = 'image';
  } else if (isVideoUrl) {
      currentMode = 'video';
  } else {
      // Without tabs or URL params, we assume default (image) but verify if we can
      // If we see "New Project" but no tabs, it's likely the Landing Page, NOT the App Mode
      // This function should be called AFTER entering a project.
      currentMode = 'image'; 
  }

  log(`Mode Detection: Current=${currentMode}, Target=${targetMode}`, 'FlowContentScript', 'debug', {
      urlVideo: isVideoUrl,
      domVideo: isVideoActive,
      domImage: isImageActive
  });

  if (currentMode === targetMode) {
      log('Mode is correct ✓', 'FlowContentScript', 'info');
      // Extra check: If URL says video but we want image, even if DOM is image, clean the URL?
      // No, let's trust DOM. But if we are in video mode DOM and want image, we switch.
      return;
  }

  // Step 2: Soft Switch (Click)
  log(`Mode mismatch! Attempting soft switch to ${targetMode}...`, 'FlowContentScript', 'warn');
  const targetTab = targetMode === 'video' ? videosTab : imagesTab;

  if (targetTab) {
      log(`Clicking ${targetMode} tab...`, 'FlowContentScript', 'info');
      if (typeof humanClick !== 'undefined') {
          await humanClick(targetTab);
      } else {
          targetTab.click();
      }
      
      await sleep(2000); // Wait for React state update

      // Re-verify
      const cleanState = targetTab.getAttribute('data-state') === 'on' ||
                         targetTab.getAttribute('aria-checked') === 'true';

      if (cleanState) {
         log('Soft switch successful ✓', 'FlowContentScript', 'info');
         return;
      }
  }

  // Step 3: Hard Switch (Reload/Redirect)
  log('Soft switch failed or tabs missing. Forcing hard switch via URL...', 'FlowContentScript', 'warn');
  
  // Construct clean URL
  const baseUrl = window.location.origin + window.location.pathname;
  
  if (targetMode === 'video') {
      window.location.href = baseUrl + '?mode=video';
  } else {
      window.location.href = baseUrl; // Default is image
  }
  
  // Halt execution forever while reloading
  await new Promise(() => {});
}

// Export entry point to global scope
if (typeof window !== 'undefined') {
  window.handleStartState = handleStartState;
  
  // 🔧 FIX v4.4: Export Utility Functions for Service Modules
  window.FlowUtils = {
    ensureAppMode, // Added in Refactoring (Simple + Robust)
    findElementNear,
    findElement,
    findElements,
    uploadImageViaAddButton, // Added for Video Gen
    humanClick,
    sleep,
    log
  };
  
  log('Entry point handleStartState() and FlowUtils exported', 'FlowContentScript', 'info');
}

// ============================================================================
// EXPORTS - Helper functions for other modules
// ============================================================================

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
    _base64ToFile,
    _fetchAndConvertImage,
    _uploadFileToInput,
    configureSettings
  };
}

log('FlowContentScript utility functions loaded', 'FlowContentScript', 'info');
