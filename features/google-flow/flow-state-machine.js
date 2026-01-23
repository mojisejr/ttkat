/**
 * Feature C: Google Flow Automation - State Machine
 *
 * Purpose: Manage Google Flow automation states and transitions
 * Pattern: State Machine with validation
 *
 * States:
 *   IDLE → START → CONFIGURE_SETTINGS → FILL_IMAGES → FILL_PROMPT → GENERATE → WAIT_RESULT → COMPLETED
 *                                              ↘ ERROR ↗
 *
 * Author: Claude (Oracle Framework)
 * Date: 2025-12-27
 * @update 2025-12-31: Use log() helper instead of logger to avoid duplicate declaration
 * @update 2026-01-14 (Phase 5): Add CONFIGURE_SETTINGS state for Portrait mode
 */

// Flow States enumeration
const FLOW_STATES = {
  // Unified Flow States (Image + Video)
  IDLE: 'IDLE',
  START: 'START',
  CONFIGURE_SETTINGS: 'CONFIGURE_SETTINGS',
  FILL_IMAGES: 'FILL_IMAGES',
  FILL_PROMPT: 'FILL_PROMPT',
  GENERATE: 'GENERATE',
  WAIT_RESULT: 'WAIT_RESULT',
  COMPLETED: 'COMPLETED',
  ERROR: 'ERROR',
  
  // Video-Specific Entry (Unified Pipeline After This)
  SWITCH_MODE: 'SWITCH_MODE'
};

// Current state
let currentState = FLOW_STATES.IDLE;
let currentProduct = null;
let currentMode = 'image'; // 'image' or 'video'
let reuseProject = false;  // Flag to skip project creation
let stateRetries = 0;
const MAX_RETRIES = 10;

/**
 * Transition to new state
 * @param {string} newState - New state to transition to
 * @param {Object} data - Optional data to pass to new state
 */
function transitionTo(newState, data = {}) {
  const oldState = currentState;

  // DEV LOG: State transition with full context
  log(`State transition: ${oldState} → ${newState}`, 'FlowStateMachine', 'info', {
    productId: currentProduct?.id,
    productName: currentProduct?.name?.substring(0, 50),
    retryCount: stateRetries,
    data
  });

  // Validate transition
  if (!isValidTransition(oldState, newState)) {
    log('Invalid state transition', 'FlowStateMachine', 'error', {
      from: oldState,
      to: newState,
      validTransitions: Object.keys(FLOW_STATES).filter(s => isValidTransition(oldState, s))
    });
    throw new Error(`Invalid state transition: ${oldState} → ${newState}`);
  }

  // Update state
  currentState = newState;

  // Reset retries when transitioning to a new non-error state
  if (newState !== FLOW_STATES.ERROR) {
    stateRetries = 0;
    log('Retry count reset', 'FlowStateMachine', 'debug');
  }

  // Execute state handler
  executeState(newState, data);
}

/**
 * Check if transition is valid
 * @param {string} from - Current state
 * @param {string} to - Target state
 * @returns {boolean}
 */
function isValidTransition(from, to) {
  const validTransitions = {
    [FLOW_STATES.IDLE]: [FLOW_STATES.START],
    [FLOW_STATES.START]: [FLOW_STATES.CONFIGURE_SETTINGS, FLOW_STATES.SWITCH_MODE, FLOW_STATES.ERROR],
    [FLOW_STATES.CONFIGURE_SETTINGS]: [FLOW_STATES.FILL_IMAGES, FLOW_STATES.ERROR],
    // Unified Pipeline (Image + Video)
    [FLOW_STATES.FILL_IMAGES]: [FLOW_STATES.FILL_PROMPT, FLOW_STATES.ERROR],
    [FLOW_STATES.FILL_PROMPT]: [FLOW_STATES.GENERATE, FLOW_STATES.ERROR],
    [FLOW_STATES.GENERATE]: [FLOW_STATES.WAIT_RESULT, FLOW_STATES.ERROR],
    // Video Entry Point (Converges to Unified Pipeline)
    [FLOW_STATES.SWITCH_MODE]: [FLOW_STATES.CONFIGURE_SETTINGS, FLOW_STATES.ERROR],
    // Common Endpoints
    [FLOW_STATES.WAIT_RESULT]: [FLOW_STATES.COMPLETED, FLOW_STATES.ERROR],
    [FLOW_STATES.COMPLETED]: [FLOW_STATES.IDLE, FLOW_STATES.SWITCH_MODE], // Allow chaining to Video Mode
    [FLOW_STATES.ERROR]: [FLOW_STATES.IDLE]
  };

  return validTransitions[from]?.includes(to) || false;
}

/**
 * Execute state handler
 * @param {string} state - State to execute
 * @param {Object} data - Optional data for the state
 */
async function executeState(state, data = {}) {
  log(`Executing state handler: ${state}`, 'FlowStateMachine', 'debug', { data });

  try {
    switch (state) {
      case FLOW_STATES.START:
        // Route to appropriate Service based on mode
        if (currentMode === 'video') {
          await window.VideoService.handleVideoStart(data);
        } else {
          await window.ImageService.handleImageStart(data);
        }
        break;
      case FLOW_STATES.CONFIGURE_SETTINGS:
        // Mode-specific configuration
        if (currentMode === 'image') {
          log('CONFIGURE_SETTINGS State: Setting Portrait mode...', 'FlowStateMachine', 'info');
          const configured = await window.ImageService.configureImageSettings();
          if (configured) {
            transitionTo(FLOW_STATES.FILL_IMAGES);
          } else {
            transitionTo(FLOW_STATES.ERROR, { reason: 'Failed to configure image settings' });
          }
        } else if (currentMode === 'video') {
          log('CONFIGURE_SETTINGS State: Selecting Veo 3.1 - Quality...', 'FlowStateMachine', 'info');
          const configured = await window.VideoService.configureVideoSettings();
          if (configured) {
            transitionTo(FLOW_STATES.FILL_IMAGES);
          } else {
            // Not critical - can proceed without settings
            log('Video settings failed, proceeding anyway', 'FlowStateMachine', 'warn');
            transitionTo(FLOW_STATES.FILL_IMAGES);
          }
        } else {
          // Unknown mode: skip settings
          transitionTo(FLOW_STATES.FILL_IMAGES);
        }
        break;
      case FLOW_STATES.FILL_IMAGES:
        await window.SharedHandlers.handleFillImages(data);
        break;
      case FLOW_STATES.FILL_PROMPT:
        await window.SharedHandlers.handleFillPrompt(data);
        break;
      case FLOW_STATES.GENERATE:
        await window.SharedHandlers.handleGenerate(data);
        break;
      case FLOW_STATES.WAIT_RESULT:
        // Route based on mode
        if (currentMode === 'video') {
          await window.VideoService.handleVideoWaitResult(data);
        } else {
          await window.ImageService.handleImageWaitResult(data);
        }
        break;
      // Video Entry Point (Converges to Unified Pipeline)
      case FLOW_STATES.SWITCH_MODE:
        await window.VideoService.handleSwitchMode(data);
        break;
      case FLOW_STATES.COMPLETED:
        await handleCompletedState(data);
        break;
      case FLOW_STATES.ERROR:
        await handleErrorState(data);
        break;
      // 🔧 FIX 2025-01-05: Add IDLE handler to prevent crash
      case FLOW_STATES.IDLE:
        // IDLE state - do nothing, just wait for next action
        log('IDLE State - waiting for next action', 'FlowStateMachine', 'debug');
        break;
      default:
        throw new Error(`Unknown state: ${state}`);
    }
  } catch (error) {
    // Log detailed error for debugging
    const errorDetails = {
      state: state,
      errorMessage: error?.message || String(error),
      errorName: error?.name,
      errorStack: error?.stack,
      productId: currentProduct?.id,
      productName: currentProduct?.name?.substring(0, 50)
    };

    console.error('[FlowStateMachine] STATE ERROR:', errorDetails);

    log(`State execution error in ${state}: ${error?.message || String(error)}`, 'FlowStateMachine', 'error', errorDetails);

    // Transition to error state if not already there
    if (state !== FLOW_STATES.ERROR) {
      transitionTo(FLOW_STATES.ERROR, {
        error: error?.message || String(error),
        failedState: state,
        errorDetails: errorDetails
      });
    }
  }
}

/**
 * Set current product for the state machine
 * @param {Object} product - Product object
 */
function setCurrentProduct(product) {
  currentProduct = product;
  log('Current product set:', 'FlowStateMachine', 'debug', product.id);
}

/**
 * Get current product
 * @returns {Object|null}
 */
function getCurrentProduct() {
  return currentProduct;
}

/**
 * Get current state
 * @returns {string}
 */
function getCurrentState() {
  return currentState;
}

/**
 * Get current mode
 * @returns {string} - 'image' or 'video'
 */
function getCurrentMode() {
  return currentMode;
}

/**
 * Initialize state machine
 * @param {Object} product - Product to process
 * @param {string} mode - 'image' or 'video'
 */
function initializeStateMachine(product, mode = 'image', reuse = false) {
  currentState = FLOW_STATES.IDLE;
  currentProduct = product;
  currentMode = mode || (product.videoPrompt ? 'video' : 'image');
  reuseProject = reuse;
  stateRetries = 0;

  log(`State Machine Initialized: Mode=${currentMode}, Product=${product.name}, ReuseProject=${reuseProject}`, 'FlowStateMachine', 'info', {
    productId: product.id,
    mode: currentMode,
    productName: product.name?.substring(0, 50),
    hasCharacterImage: !!product.characterImageUrl,
    hasPrompt: !!product.imagePrompt,
    hasVideoPrompt: !!product.videoPrompt
  });

  // Start state machine
  transitionTo(FLOW_STATES.START, { product, reuseProject });
}

/**
 * Reset state machine to IDLE
 */
function resetStateMachine() {
  log('State Machine Reset', 'FlowStateMachine', 'info', {
    previousState: currentState,
    productId: currentProduct?.id
  });
  currentState = FLOW_STATES.IDLE;
  currentProduct = null;
  stateRetries = 0;
}

// ============================================================================
// HELPER FUNCTIONS (Internal)
// ============================================================================

/**
 * Find "New Project" button
 * Strategy: Look for "New Project" text or '+' icon
 * @returns {Promise<HTMLElement>}
 */
async function _findNewProjectButton() {   
    // Strategy 1: Find by primary call-to-action text "Create Image" or "Text to Video"
    // This is often the big card/button in the main area (top-left or center)
    const createImgBtn = await _findByText('button', 'Create Image', { exact: false });
    if (createImgBtn) return createImgBtn;

    const textToVideoBtn = await _findByText('button', 'Text to Video', { exact: false });
    if (textToVideoBtn) return textToVideoBtn;

    // Strategy 2: Find by text "New project" (Legacy or explicit button)
    const newProjectBtn = await _findByText('button', 'New project', { exact: false });
    if (newProjectBtn) return newProjectBtn;

    // Strategy 3: Specific icon "add_2" but try to avoid top-right header icons
    // We prefer huge buttons or those with text
    const byIcon = await findElement('button:has(i.google-symbols)', { iconText: 'add_2', timeout: 1000 });
    if (byIcon) return byIcon;

    return null;
}

/**
 * Click Generate Button
 * @param {HTMLElement} btn 
 */
async function _clickGenerateButton(btn) {
    await humanClick(btn);
}

// ============================================================================
// STATE HANDLERS (Skeleton - Full implementation in Phase 2 & 3)
// ============================================================================

/**
 * START State Handler
 * Find and click "New Project" button
 */
// 🔧 NOTE: handleStartState delegates to the version in flow-content-script.js
// which strictly separates Image and Video flows.

/**
 * FILL_IMAGES State Handler
 * Upload character image and product image
 * Phase 2: Full implementation
 */
/**
 * FILL_IMAGES State Handler
 * Upload character image and product image
 */
async function handleFillImagesState(data) {
  log('FILL_IMAGES State: Uploading images', 'FlowStateMachine', 'info');

  if (await checkStop()) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
  }

  const product = getCurrentProduct();
  if (!product) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'No product set' });
  }

  const uploadedImages = (typeof getUploadedImages === 'function') ? getUploadedImages() : { character: false, product: false };
  
  // Random scroll
  await randomScroll();
  await sleep(500 + Math.random() * 1000);

  // Upload Character Image
  if (product.characterImageUrl && !uploadedImages.character) {
    log('Uploading character image...', 'FlowStateMachine', 'info');
    try {
      await uploadImageViaAddButton(product.characterImageUrl, 'character', 0);
      uploadedImages.character = true;
      if (typeof setUploadedImages === 'function') setUploadedImages(uploadedImages);
    } catch (error) {
      log(`Character upload failed: ${error.message}`, 'FlowStateMachine', 'error');
      if (incrementRetry()) {
        await sleep(2000);
        return executeState(FLOW_STATES.FILL_IMAGES);
      }
      return transitionTo(FLOW_STATES.ERROR, { reason: 'Character image upload failed' });
    }
  }

  await sleep(1000 + Math.random() * 2000);
  await randomMouseWander(1, 2);

  // Upload Product Image
  if (product.imageUrl && !uploadedImages.product) {
    // Wait for new add button
    let newAddButtonFound = false;
    for (let i = 0; i < 30; i++) {
      await sleep(200);
      const addButtons = findAllAddButtons();
      const clickableButtons = addButtons.filter(btn => btn.offsetParent !== null);
      if (clickableButtons.length > 0) {
        newAddButtonFound = true;
        break;
      }
    }

    log('Uploading product image...', 'FlowStateMachine', 'info');
    try {
      await uploadImageViaAddButton(product.imageUrl, 'product', 0); // Still index 0 as it's the next available button
      uploadedImages.product = true;
      if (typeof setUploadedImages === 'function') setUploadedImages(uploadedImages);
    } catch (error) {
      log(`Product upload failed: ${error.message}`, 'FlowStateMachine', 'error');
      if (incrementRetry()) {
        await sleep(2000);
        return executeState(FLOW_STATES.FILL_IMAGES);
      }
      return transitionTo(FLOW_STATES.ERROR, { reason: 'Product image upload failed' });
    }
  }

  await sleep(1000 + Math.random() * 1500);
  transitionTo(FLOW_STATES.FILL_PROMPT);
}

/**
 * FILL_PROMPT State Handler
 * Type/paste image prompt into textarea
 * Phase 3: Full implementation
 */
/**
 * FILL_PROMPT State Handler
 * Type/paste image prompt into textarea
 */
async function handleFillPromptState(data) {
  log('FILL_PROMPT State: Filling prompt', 'FlowStateMachine', 'info');

  if (await checkStop()) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
  }

  const product = getCurrentProduct();
  if (!product || !product.imagePrompt) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'No product or prompt' });
  }

  await randomMouseWander(2, 3);

  // Find prompt textarea (Assuming SELECTORS is available from flow-content-script.js via global scope or define locally)
  // Since SELECTORS is not exported from flow-content-script.js, we must rely on findElement logic or re-declare.
  // flow-content-script.js DOES NOT export SELECTORS.
  // We must define SELECTORS here or use the hardcoded selector.
  // Re-using findElement which IS exported.
  
  // Note: We need the selector string here.
  const promptInputSelector = [
    'textarea#PINHOLE_TEXT_AREA_ELEMENT_ID',
    'textarea[placeholder*="Generate an image"]',
    'textarea'
  ];

  const promptInput = await findElement(promptInputSelector, { timeout: 10000 });

  if (!promptInput) {
    log('Prompt textarea not found', 'FlowStateMachine', 'error');
    if (incrementRetry()) {
      await sleep(2000);
      return executeState(FLOW_STATES.FILL_PROMPT);
    }
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Prompt textarea not found' });
  }

  promptInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await sleep(500 + Math.random() * 500);
  await hoverBeforeClick(promptInput, 300, 600);
  await thinkingPause(1000, 2500);
  promptInput.focus();

  // Type/paste prompt
  await humanTypePaste(promptInput, product.imagePrompt);
  await sleep(500 + Math.random() * 500);
  await randomScroll();
  await thinkingPause(800, 2000);

  // 🔧 FIX: Ensure Settings are Configured (Portrait Mode)
  log('Configuring settings (Portrait, 1 image)...', 'FlowStateMachine', 'info');
  try {
     // Access the function from the window.flowAutomation scope
     if (typeof window.flowAutomation?.configureSettings === 'function') {
         // Configure: Portrait (9:16), 1 Image
         await window.flowAutomation.configureSettings('Portrait', '1');
     } else {
         log('configureSettings function not found, skipping', 'FlowStateMachine', 'warn');
     }
  } catch (error) {
     log(`Settings configuration warning: ${error.message}`, 'FlowStateMachine', 'warn');
     // Continue even if settings fail
  }

  transitionTo(FLOW_STATES.GENERATE);
}

/**
 * GENERATE State Handler
 * Click generate button
 * Phase 3: Full implementation
 */
/**
 * GENERATE State Handler
 * Click generate button
 */
async function handleGenerateState(data) {
  log('GENERATE State: Clicking generate button', 'FlowStateMachine', 'info');

  if (await checkStop()) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
  }

  await randomMouseWander(1, 2);

  let generateBtn = null;
  if (typeof _findGenerateButtonNearTextarea === 'function') {
    generateBtn = _findGenerateButtonNearTextarea();
  }
  
  if (!generateBtn) {
    // Fallback search
    generateBtn = await findElement('button:has(i.google-symbols)', {
      timeout: 5000,
      iconText: 'arrow_forward'
    });
  }

  if (!generateBtn) {
    log('Generate button not found', 'FlowStateMachine', 'error');
    if (incrementRetry()) {
      await sleep(2000);
      return executeState(FLOW_STATES.GENERATE);
    }
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Generate button not found' });
  }

  if (typeof _clickGenerateButton === 'function') {
    await _clickGenerateButton(generateBtn);
    transitionTo(FLOW_STATES.WAIT_RESULT);
  } else {
    // Fallback click
    await humanClick(generateBtn);
    transitionTo(FLOW_STATES.WAIT_RESULT);
  }
}

// ============================================================================
// VIDEO GENERATION STATE HANDLERS
// ============================================================================

/**
 * SWITCH_MODE State Handler
 */
async function handleSwitchModeState(data) {
  log('SWITCH_MODE State: Switching to Frames to Video', 'FlowStateMachine', 'info');
  
  if (typeof window.flowAutomation?.switchMode !== 'function') {
     throw new Error('switchMode function not found in content script');
  }

  const success = await window.flowAutomation.switchMode('Frames to Video');
  if (!success) {
     if (incrementRetry()) return executeState(FLOW_STATES.SWITCH_MODE);
     return transitionTo(FLOW_STATES.ERROR, { reason: 'Failed to switch mode' });
  }

  // Extra stabilization time after mode switch
  await sleep(2000);
  transitionTo(FLOW_STATES.UPLOAD_START_FRAME);
}

/**
 * UPLOAD_START_FRAME State Handler
 */
async function handleUploadStartFrameState(data) {
  log('UPLOAD_START_FRAME State: Uploading generated image', 'FlowStateMachine', 'info');

  const product = getCurrentProduct();
  if (!product.generatedImageUrl) {
     return transitionTo(FLOW_STATES.ERROR, { reason: 'No generatedImageUrl for video' });
  }

  if (typeof window.flowAutomation?.uploadStartFrame !== 'function') {
      throw new Error('uploadStartFrame function not found');
  }

  try {
      const result = await window.flowAutomation.uploadStartFrame(product.generatedImageUrl);
      log(`Upload start frame result: ${result}`, 'FlowStateMachine', 'info');
      await sleep(1000);
      transitionTo(FLOW_STATES.FILL_VIDEO_PROMPT);
  } catch (error) {
      log(`Upload start frame failed: ${error.message}`, 'FlowStateMachine', 'error');
      if (incrementRetry()) {
          log(`Retrying UPLOAD_START_FRAME (Attempt ${stateRetries}/${MAX_RETRIES})`, 'FlowStateMachine', 'warn');
          await sleep(2000);
          return executeState(FLOW_STATES.UPLOAD_START_FRAME);
      }
      return transitionTo(FLOW_STATES.ERROR, { reason: `Start frame upload failed: ${error.message}` });
  }
}

/**
 * FILL_VIDEO_PROMPT State Handler
 */
/**
 * FILL_VIDEO_PROMPT State Handler
 */
async function handleFillVideoPromptState(data) {
  log('FILL_VIDEO_PROMPT State: Filling prompt', 'FlowStateMachine', 'info');
  
  if (await checkStop()) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
  }

  const product = getCurrentProduct();
  if (!product || !product.videoPrompt) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'No product or video prompt' });
  }

  await randomMouseWander(2, 3);

  // Use robust selectors matching content script
  const promptInputSelector = [
    'textarea#PINHOLE_TEXT_AREA_ELEMENT_ID',
    'textarea[placeholder*="Describe"]',
    'textarea[placeholder*="video"]', // Video specific?
    'textarea[aria-label*="Prompt"]',
    'textarea'
  ];

  const promptInput = await findElement(promptInputSelector, { timeout: 10000 });

  if (!promptInput) {
    log('Video prompt textarea not found', 'FlowStateMachine', 'error');
    if (incrementRetry()) {
      await sleep(2000);
      return executeState(FLOW_STATES.FILL_VIDEO_PROMPT);
    }
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Video prompt textarea not found' });
  }

  promptInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await sleep(500 + Math.random() * 500);
  await hoverBeforeClick(promptInput, 300, 600);
  promptInput.focus();

  // Type/paste prompt
  let promptText = product.videoPrompt;
  
  // Revert to Full JSON Prompt (User Request 2026-01-10)
  // We want the full object stringified in the input field
  try {
     if (typeof promptText === 'object' && promptText !== null) {
         promptText = JSON.stringify(promptText); // Convert object to string
         log('Converted object videoPrompt to JSON string for input', 'FlowStateMachine', 'info');
     } else if (typeof promptText === 'string') {
         // It's already a string, check if it's JSON just for logging, but use as is
         if (promptText.trim().startsWith('{')) {
             log('Using provided JSON string videoPrompt as is', 'FlowStateMachine', 'info');
         } else {
             log('Using provided raw string videoPrompt as is', 'FlowStateMachine', 'info');
         }
     }
  } catch (e) {
      log('Error preparing videoPrompt, using raw value', 'FlowStateMachine', 'error', e);
  }

  await humanTypePaste(promptInput, promptText);
  await sleep(500 + Math.random() * 500);
  await thinkingPause(800, 2000);
  
  transitionTo(FLOW_STATES.GENERATE_VIDEO);
}


/**
 * GENERATE_VIDEO State Handler
 */
async function handleGenerateVideoState(data) {
   log('GENERATE_VIDEO State: Clicking generate', 'FlowStateMachine', 'info');
   await handleGenerateState(data); // Reuse existing generate handler
}

/**
 * WAIT_RESULT State Handler
 * Poll for generated image or video
 */
async function handleWaitResultState(data) {
  log('WAIT_RESULT State: Waiting for result', 'FlowStateMachine', 'info');

  let rateLimitRetries = 0;
  // const MAX_RATE_LIMIT_RETRIES = 3; // Unused
  // const RATE_LIMIT_BACKOFF_BASE = 30000; // Unused

  const startTime = Date.now();
  const timeout = 300000; // 5 min for video
  const pollInterval = 5000;

  await sleep(3000);

  while (Date.now() - startTime < timeout) {
    if (await checkStop()) {
      return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
    }

    // Image Selectors
    const resultImgSelector = [
      'img[alt^="Flow Image:"]',
      'img[src*="storage.googleapis.com/ai-sandbox-videofx"]',
      '[role="img"]'
    ];
    
    // Video Selectors - Expanded
    const resultVideoSelector = [
       'video',
       '[role="presentation"] video',
       'video[src*="storage.googleapis.com"]',
       'video[src^="blob:"]' 
    ];
    
    const product = getCurrentProduct();
    const isVideoJob = !!product?.videoPrompt; 

    // Check for "Still Generating" indicators
    const pageText = document.body.innerText;
    const isStillGenerating = /generating|creating|processing|hold on/i.test(pageText) || 
                              !!document.querySelector('[role="progressbar"]');

    if (isVideoJob) {
       log('Video Detection: Iterating over all video elements...', 'FlowStateMachine', 'debug');
       
       const allVideos = Array.from(document.querySelectorAll('video'));
       const resultVideos = allVideos.filter(v => {
           // Skip videos in input/frame area
           const isInputArea = v.closest('.sc-aa137585-0, .kqUDJM, .sc-408537d4-0') || 
                              v.closest('[data-type="input-area"]');
           return !isInputArea;
       });

       log(`Found ${allVideos.length} total videos, ${resultVideos.length} result candidates`, 'FlowStateMachine', 'debug');

       let detectedVideoUrl = null;
       
       for (const v of resultVideos) {
           let src = v.src || v.currentSrc;
           if (!src) {
               const source = v.querySelector('source');
               if (source) src = source.src;
           }

           if (src && (src.includes('videofx/video/') || src.startsWith('blob:'))) {
               // Check for confirmation markers in the DOM
               const downloadButton = Array.from(document.querySelectorAll('button, a')).find(el => 
                   (el.textContent?.toLowerCase().includes('download') || el.querySelector('i')?.textContent?.includes('download'))
               );
               
               const hasAddToScene = document.body.innerText.includes('Add to scene');
               const hasDuration = /\d+:\d+/.test(document.body.innerText);

               // If it's a cloud URL, it's almost certainly the result
               // If it's a blob, we want to see other markers like Download button or Add to scene
               if (src.includes('videofx/video/') || (downloadButton || hasAddToScene || hasDuration)) {
                   detectedVideoUrl = src;
                   log('Generated VIDEO detected!', 'FlowStateMachine', 'info', { 
                       src: src.substring(0, 100),
                       hasDownload: !!downloadButton,
                       hasAddToScene,
                       hasDuration
                   });
                   break;
               }
           }
       }

       if (detectedVideoUrl) {
            return transitionTo(FLOW_STATES.COMPLETED, {
                flowProjectUrl: window.location.href,
                videoUrl: detectedVideoUrl
            });
       }
       
       if (isStillGenerating) {
           log('Video is still generating (detected via UI/Text), continuing to poll...', 'FlowStateMachine', 'debug');
       }

       // CRITICAL: In a video job, we DO NOT fall through to image detection
       // because the frame we just uploaded (or video poster) will look like a result image.
       await sleep(pollInterval);
       continue;
    }

    // Default: Check for Image
    const resultImg = await findElement(resultImgSelector, { timeout: 1000, visible: false });
    if (resultImg && typeof _isValidGeneratedImage === 'function' && _isValidGeneratedImage(resultImg)) {
       log('Generated image found!', 'FlowStateMachine', 'info');
       return transitionTo(FLOW_STATES.COMPLETED, {
         flowProjectUrl: window.location.href,
         generatedImageUrl: resultImg.src || resultImg.currentSrc
       });
    }

    await sleep(pollInterval);
  }

  transitionTo(FLOW_STATES.ERROR, { 
      reason: isVideoJob ? 'Video generation timeout' : 'Image generation timeout',
      failedState: 'WAIT_RESULT'
  });
}

/**
 * COMPLETED State Handler
 * Project successfully created
 */
async function handleCompletedState(data) {
  log('COMPLETED State', 'FlowStateMachine', 'info', data);

  // --------------------------------------------------------------------------
  // CHAINED FLOW: Chaining Image -> Video (Product-Level Unified Flow)
  // --------------------------------------------------------------------------
  if (currentMode === 'image' && currentProduct?.videoPrompt && data.generatedImageUrl) {
      log('🔗 Chain Start: Image finish, transitioning to Video flow', 'FlowStateMachine');
      
      // 1. Notify background to save intermediate result (but HOLD the queue)
      if (typeof chrome !== 'undefined' && chrome.runtime) {
          chrome.runtime.sendMessage({
            action: 'FLOW_IMAGE_PARTIAL_COMPLETED', // New action: Save Iamge, Don't Close
            productId: currentProduct.id,
            state: 'PARTIAL_COMPLETED',
            flowProjectUrl: data.flowProjectUrl,
            generatedImageUrl: data.generatedImageUrl
          });
      }

      // 2. Prepare for Video Flow
      const product = getCurrentProduct();
      product.generatedImageUrl = data.generatedImageUrl; // Memory Injection for Video Gen
      setCurrentProduct(product);
      
      currentMode = 'video';
      reuseProject = true; // Use same tab/project

      // 3. Clear upload state (Critical: Remove old image flags so Video Upload can run)
      if (window.FlowSchema && typeof window.FlowSchema.clearUploadState === 'function') {
          window.FlowSchema.clearUploadState();
          log('Cleaned upload state for video phase', 'FlowStateMachine', 'debug');
      }

      // 4. Verification Checkpoint (Optional but Recommended)
      await sleep(1000); 

      // 5. Jump to Switch Mode
      return transitionTo(FLOW_STATES.SWITCH_MODE);
  }

  // --------------------------------------------------------------------------
  // NORMAL COMPLETION (Video Finished OR Image Only)
  // --------------------------------------------------------------------------

  // Send completion message to background
  if (typeof chrome !== 'undefined' && chrome.runtime) {
    
    // Determine if VIDEO or IMAGE completion
    if (data.videoUrl) {
        chrome.runtime.sendMessage({
          action: 'VIDEO_PROJECT_COMPLETED', // <--- New Action for Video
          productId: currentProduct?.id,
          state: 'COMPLETED',
          flowProjectUrl: data.flowProjectUrl,
          videoUrl: data.videoUrl // Field name matches background.js expectation
        });
    } else {
        chrome.runtime.sendMessage({
          action: 'FLOW_PROJECT_COMPLETED',
          productId: currentProduct?.id,
          state: 'COMPLETED',
          flowProjectUrl: data.flowProjectUrl,
          generatedImageUrl: data.generatedImageUrl
        });
    }
  }

  // 🔧 FIX 2025-01-05: DO NOT close tab here
  // Let background.js handle tab closing via closeFlowTabs()
  // This prevents service worker termination during multi-product automation
  //
  // Why: Content script closing tab → service worker terminates
  // → sleep() in background doesn't resolve → next product never starts
  //
  // Solution: Keep tab open until background.js is done with all products

  // 🔧 FIX 2025-01-05: DO NOT transition to IDLE
  // Transitioning to IDLE causes unnecessary state change and potential issues
  // Just stay in COMPLETED state - background will handle next product
  // Tab will be closed by background.js after starting next product

  log('COMPLETED - staying in COMPLETED state, waiting for background to process next product', 'FlowStateMachine', 'debug');
}

/**
 * ERROR State Handler
 * Something went wrong
 */
async function handleErrorState(data) {
  log('ERROR State', 'FlowStateMachine', 'error', data);

  const product = getCurrentProduct();
  const isVideoJob = !!product?.videoPrompt;
  const action = isVideoJob ? 'VIDEO_PROJECT_ERROR' : 'FLOW_PROJECT_ERROR';

  const errorData = {
    action: action,
    productId: currentProduct?.id,
    error: data.error || 'Unknown error',
    failedState: data.failedState || currentState
  };

  // Send error to background
  if (typeof chrome !== 'undefined' && chrome.runtime) {
    chrome.runtime.sendMessage(errorData);
  }

  // Reset to IDLE after error
  setTimeout(() => {
    resetStateMachine();
  }, 2000);
}

/**
 * Check if automation should stop
 * Helper function that checks chrome.storage directly
 * @returns {Promise<boolean>}
 */
async function checkStop() {
  // Check chrome.storage directly (avoid infinite recursion with window.checkStop)
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    return new Promise((resolve) => {
      chrome.storage.local.get(['stopFlowAutomation'], (result) => {
        resolve(result.stopFlowAutomation || false);
      });
    });
  }

  return false;
}

/**
 * Increment retry count for current state
 * @returns {boolean} - True if should continue, false if max retries reached
 */
function incrementRetry() {
  stateRetries++;
  log(`Retry count incremented: ${stateRetries}/${MAX_RETRIES}`, 'FlowStateMachine', 'debug', {
    currentState,
    productId: currentProduct?.id
  });

  if (stateRetries >= MAX_RETRIES) {
    log('Max retries reached', 'FlowStateMachine', 'error', {
      state: currentState,
      retries: stateRetries,
      maxRetries: MAX_RETRIES,
      productId: currentProduct?.id
    });
    transitionTo(FLOW_STATES.ERROR, { reason: 'Max retries reached' });
    return false;
  }

  return true;
}

// ============================================================================
// ============================================================================
// EXPORTS
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    FLOW_STATES,
    transitionTo,
    isValidTransition,
    getCurrentState,
    getCurrentProduct,
    getCurrentMode,
    setCurrentProduct,
    initializeStateMachine,
    resetStateMachine,
    incrementRetry
  };
}
