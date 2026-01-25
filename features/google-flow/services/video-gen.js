/**
 * Video Generation Service
 * 
 * Handles all Video-specific logic for Google Flow Automation
 * - Mode switching (Text to Video <-> Frames to Video)
 * - Start Frame upload
 * - Video generation flow
 * - Video validation
 * 
 * Dependencies: Requires window-scoped utilities (findElement, log, humanClick, etc.)
 * Load Order: After core utils, before state machine
 * 
 * @author Oracle Framework
 * @date 2026-01-13
 */

// ============================================================================
// VIDEO-SPECIFIC SELECTORS
// ============================================================================

const VIDEO_SELECTORS = {
  // Generated video result (Frames to Video mode)
  generatedVideo: [
    'video[src*="storage.googleapis.com/ai-sandbox-videofx/video"]',  // Primary: Google Flow video storage
    'video[src*="storage.googleapis.com"]',  // Fallback: any Google storage video
    '[role="presentation"] video',  // Role-based
    'video[src^="blob:"]',  // Blob URLs (sometimes used temporarily)
    'video[poster]',  // Videos with poster images
    'video'  // Last resort - will be filtered by URL validation
  ],

  // Mode switcher trigger button (combobox that opens mode menu)
  modeTrigger: [
    'button[role="combobox"]',  // Primary: ARIA combobox role
    'button:has(span:contains("Frames to Video"))',  // Fallback: text-based
    'button:has(span:contains("Video"))', // Generic
    'button' // Fallback for Proximity Search
  ],

  // Mode menu (listbox container)
  modeMenu: [
    '[role="listbox"]',  // Primary: ARIA listbox role
    '[role="menu"]'  // Fallback: generic menu
  ],

  // Mode option items (individual menu items)
  modeOption: [
    '[role="option"]',  // Primary: ARIA option role
    'button:has(span:contains("Frames to Video"))',  // Specific mode options
    'button:has(span:contains("Text to Video"))'
  ],
  
  // Tune Button (Settings) - Proximity Target
  tuneButton: [
      'button:has(i)',
      'button',
      'i.material-icons-outlined',
      'i.google-symbols'
  ],
  
  // Add Button (Frame Slot) - Proximity Target
  addFrameButton: [
      'button:has(i)',
      'button'
  ]
};

// ============================================================================
// VIDEO VALIDATION HELPERS
// ============================================================================

/**
 * Validate generated video (for Frames to Video mode)
 * Phase 3: Video-specific validation logic (URL-based, no size checks)
 * @param {HTMLVideoElement} video - Video element to validate
 * @returns {boolean} - True if valid generated video
 */
function isValidGeneratedVideo(video) {
  if (!video) return false;

  // Type check: must be a VIDEO element
  if (video.tagName !== 'VIDEO') {
    log('⚠️ Element is not a video tag, skipping', 'VideoService', 'debug');
    return false;
  }

  // Get video attributes
  const src = video.src || video.currentSrc || video.getAttribute('src') || '';
  const poster = video.poster || video.getAttribute('poster') || '';

  // Must have a src
  if (!src) {
    log('⚠️ Video has no src, skipping', 'VideoService', 'debug');
    return false;
  }

  // Exclude: blob URLs (temporary/preview only)
  if (src.startsWith('blob:')) {
    log('⚠️ Video is blob URL (temporary), skipping', 'VideoService', 'debug');
    return false;
  }

  // Primary validation: Google Flow video storage URL
  if (src.includes('storage.googleapis.com/ai-sandbox-videofx/video')) {
    log('✅ Valid generated video found (Google Flow storage)', 'VideoService', 'info', {
      src: src.substring(0, 80)
    });
    return true;
  }

  // Fallback: Any Google storage video with a poster (high confidence)
  if (src.includes('storage.googleapis.com') && poster) {
    log('✅ Valid generated video found (Google storage + poster)', 'VideoService', 'info', {
      src: src.substring(0, 80)
    });
    return true;
  }

  // Reject: doesn't match expected patterns
  log('⚠️ Video does not match expected URL patterns, skipping', 'VideoService', 'debug', {
    src: src.substring(0, 80)
  });
  return false;
}

// ============================================================================
// MODE SWITCHING
// ============================================================================

/**
 * Switch Generation Mode (Text to Video <-> Frames to Video)
 * @param {string} targetMode - 'Text to Video' or 'Frames to Video'
 * @returns {Promise<boolean>}
 */
async function switchMode(targetMode) {
  log(`Switching mode to: ${targetMode}`, 'VideoService', 'info');
  
  try {
    // 1. Check current mode (by looking for trigger text)
    const indicators = await findElements(VIDEO_SELECTORS.modeTrigger);
    let currentModeBtn = null;
    
    // Strategy: The button itself usually contains the text of the selected mode
    for (const btn of indicators) {
       log(`Testing button for mode indicator: "${btn.textContent}"`, 'VideoService', 'debug');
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
       log('Mode switcher not found', 'VideoService', 'warn');
       return false;
    }

    log(`Current mode button text: "${currentModeBtn.textContent}"`, 'VideoService', 'debug');

    if (currentModeBtn.textContent.includes(targetMode)) {
      log(`Already in ${targetMode} mode`, 'VideoService', 'info');
      return true;
    }

    // 2. Open Menu
    log('Clicking mode switcher...', 'VideoService', 'debug');
    await humanClick(currentModeBtn);
    
    await sleep(800); // Wait for animation

    // 3. Select Option
    // Radix UI often puts the listbox at the end of the body, so we search document-wide
    const options = await findElements(VIDEO_SELECTORS.modeOption);
    log(`Found ${options.length} mode options`, 'VideoService', 'debug');
    
    const targetOption = options.find(opt => opt.textContent.includes(targetMode));
    
    if (targetOption) {
       log(`Found option: ${targetOption.textContent}, clicking...`, 'VideoService', 'info');
       await humanClick(targetOption);
       
       // Increased wait for mode switch transition - frames to video mode can be heavy
       log('Waiting for mode transition to settle...', 'VideoService', 'debug');
       await sleep(3000); 

       // Verification (Enhanced Robustness)
       if (targetMode === 'Frames to Video') {
           log('Verifying Frames to Video UI (checking for Add Frame button near prompt)...', 'VideoService', 'debug');
           try {
               const frameBtn = await window.FlowUtils.findElementNear(
                   VIDEO_SELECTORS.addFrameButton, 
                   'textarea#PINHOLE_TEXT_AREA_ELEMENT_ID', 
                   { timeout: 3000 }
               );
               if (frameBtn) {
                   log('✅ Frames to Video UI Verified.', 'VideoService', 'info');
               } else {
                   log('⚠️ Verification Warning: Add Frame button not found immediately.', 'VideoService', 'warn');
               }
           } catch (e) { /* ignore verification error */ }
       }
       
       return true;
    } else {
       log(`Option "${targetMode}" not found`, 'VideoService', 'error');
       // Try clicking button again to close
       await humanClick(currentModeBtn);
       return false;
    }

  } catch (error) {
    log(`Error switching mode: ${error.message}`, 'VideoService', 'error');
    return false;
  }
}

// ============================================================================
// START FRAME UPLOAD
// ============================================================================

/**
 * Upload Start Frame for Video
 * Uses Proximity Logic to find the "Add" button nearest to the Textarea
 * @param {string} imageUrl - URL of the start frame image
 * @returns {Promise<void>}
 */
async function uploadStartFrame(imageUrl) {
   log('Uploading Start Frame for Video (Frames to Video)...', 'VideoService', 'info');

   // 1. Clear existing image if present (Proximity: First Frame button near prompt)
   try {
       const closeButton = await window.FlowUtils.findElementNear(
           ['button:has(i)', 'i'], 
           'textarea#PINHOLE_TEXT_AREA_ELEMENT_ID', 
           { iconText: 'close', timeout: 2000 }
       );
       
       if (closeButton) {
           log('Existing image found in First Frame slot. Clearing it first...', 'VideoService', 'info');
           await humanClick(closeButton);
           await sleep(1000);
       }
   } catch (e) { /* ignore cleanup errors */ }

   // 2. Find Target Slot (The First "Add" button near the prompt)
   const targetButton = await window.FlowUtils.findElementNear(
       VIDEO_SELECTORS.addFrameButton,
       'textarea#PINHOLE_TEXT_AREA_ELEMENT_ID',
       { iconText: 'add', timeout: 5000 }
   );
   
   if (!targetButton) {
       log('Critical: Could not locate Frame Slot button via Proximity. Falling back to Index 0.', 'VideoService', 'warn');
       return uploadImageViaAddButton(imageUrl, 'start_frame', 0);
   }
   
   log('Targeting specific button element for Start Frame (Found via Proximity)', 'VideoService', 'info');
   
   // 3. Upload the correct imageUrl
   await window.FlowUtils.uploadImageViaAddButton(imageUrl, 'start_frame', targetButton);
}

/**
 * Configure Video Settings (Veo 3.1)
 * Uses Proximity Logic (v4.4) to avoid Header traps
 * @returns {Promise<boolean>} - True if configured successfully
 */
async function configureVideoSettings() {
  log('CONFIGURE_VIDEO_SETTINGS: Selecting Veo 3.1 - Quality model', 'VideoService', 'info');

  // 🔧 FIX v4.0: Wait for UI to stabilize after mode switch (prevent click interception)
  await sleep(3000);

  try {
    // 1. Find Tune button using Proximity Logic (Nearest to Textarea)
    const tuneButton = await window.FlowUtils.findElementNear(
        VIDEO_SELECTORS.tuneButton, 
        'textarea#PINHOLE_TEXT_AREA_ELEMENT_ID', 
        { iconText: 'tune', timeout: 5000 }
    );

    if (!tuneButton) {
      log('Tune button not found (Proximity Search Failed), skipping video settings', 'VideoService', 'warn');
      return false;
    }

    log('Found Tune button via Proximity, clicking...', 'VideoService', 'debug');
    await humanClick(tuneButton);
    await sleep(2000); // Wait for menu animation

    // 🔧 FIX v4.5: Open Model Combobox First (2-Step Interaction)
    log('Step 2: Searching for Model Selector inside Settings Panel...', 'VideoService', 'debug');
    
    let modelSelector = null;
    const startSearch = Date.now();
    
    // Attempt to find the Model Selector (Combobox) that is visible
    while (Date.now() - startSearch < 3000) {
        const visibleComboboxes = Array.from(document.querySelectorAll('button[role="combobox"]'))
            .filter(el => {
                const rect = el.getBoundingClientRect();
                return rect.width > 0 && rect.height > 0 && 
                       window.getComputedStyle(el).visibility === 'visible';
            });
            
        // Heuristic: The model selector usually contains the current model name (Veo/Imagen)
        modelSelector = visibleComboboxes.find(el => {
            const text = el.textContent || '';
            return text.includes('Veo') || text.includes('Imagen');
        });
        
        // Fallback: If only a few comboboxes, pick the first one (usually Model is top)
        if (!modelSelector && visibleComboboxes.length > 0 && visibleComboboxes.length < 5) {
            modelSelector = visibleComboboxes[0];
        }

        if (modelSelector) break;
        await sleep(500);
    }

    if (modelSelector) {
         log(`Found Model Selector [${modelSelector.textContent.trim()}], clicking to open options...`, 'VideoService', 'info');
         await humanClick(modelSelector);
         await sleep(1000); // Wait for dropdown options
    } else {
         log('⚠️ Model Selector combobox not explicitly found. Trying blind search for options...', 'VideoService', 'warn');
    }

    // 3. Find "Veo 3.1 - Quality" option in the menu (now exposed)
    const qualityOptions = Array.from(document.querySelectorAll('button, [role="option"], [role="menuitem"]'))
      .filter(el => {
        const text = el.textContent || '';
        return text.includes('Veo 3.1') && text.includes('Quality');
      });

    if (qualityOptions.length === 0) {
      log('❌ Veo 3.1 - Quality option not found in menu. (Selector/Menu failed to open?)', 'VideoService', 'error');
      
      // Dump UI state for debugging
      const visibleTexts = Array.from(document.querySelectorAll('button[role="combobox"], [role="option"]'))
          .filter(el => el.offsetWidth > 0)
          .map(el => el.textContent.trim())
          .join(' | ');
      log(`Debug UI Dump: ${visibleTexts.substring(0, 200)}...`, 'VideoService', 'debug');

      // Attempt clean exit: Click Tune again to close
      await humanClick(tuneButton);
      return false;
    }

    const qualityOption = qualityOptions[0];
    
    // Check if already selected
    if (qualityOption.getAttribute('aria-selected') === 'true') {
        log('Veo 3.1 - Quality is already selected.', 'VideoService', 'info');
    } else {
        log(`Found target option "${qualityOption.textContent.trim()}", selecting...`, 'VideoService', 'info');
        await humanClick(qualityOption);
        await sleep(2000); // Wait for selection to apply
    }

    log('✅ Video settings configured: Veo 3.1 - Quality', 'VideoService', 'info');
    return true;

  } catch (error) {
    log(`Error configuring video settings: ${error.message}`, 'VideoService', 'error');
    return false;
  }
}

// ============================================================================
// VIDEO FLOW STATE HANDLERS
// ============================================================================

/**
 * START State Handler - VIDEO FLOW
 * Logic: Reuse Project? -> (Skip Click) -> Wait -> SWITCH_MODE
 * @param {Object} data - State data {reuseProject: boolean}
 * @returns {Promise<void>}
 */
async function handleVideoStartState(data) {
  log('START State [VIDEO]: Checking project reuse', 'VideoService', 'info');

  try {
    // Check stop flag
    if (await checkStop()) return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });

    // 1. Handle Project Reuse
    if (data.reuseProject) {
       log('Reusing existing project, skipping New Project step', 'VideoService', 'info');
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

    log('Transitioning to SWITCH_MODE', 'VideoService', 'info');
    return transitionTo(FLOW_STATES.SWITCH_MODE);

  } catch (error) {
    log(`handleVideoStartState error: ${error.message}`, 'VideoService', 'error');
    return transitionTo(FLOW_STATES.ERROR, { reason: error.message });
  }
}

/**
 * SWITCH_MODE State Handler
 * Switches from default mode (Create Image) to "Frames to Video"
 * @param {Object} data - State data
 * @returns {Promise<void>}
 */
async function handleSwitchModeState(data) {
  log('SWITCH_MODE State: Switching to Frames to Video mode', 'VideoService', 'info');

  try {
    // Check stop flag
    if (await checkStop()) return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });

    // Random mouse wander (simulate natural behavior)
    await randomMouseWander(2, 3);

    // Switch to Frames to Video mode
    const success = await switchMode('Frames to Video');

    if (!success) {
      log('Mode switch failed', 'VideoService', 'error');
      if (incrementRetry()) {
        await sleep(2000);
        return executeState(FLOW_STATES.SWITCH_MODE);
      }
      return transitionTo(FLOW_STATES.ERROR, { reason: 'Mode switch failed' });
    }

    log('Mode switched successfully, transitioning to CONFIGURE_SETTINGS', 'VideoService', 'info');

    // Transition to CONFIGURE_SETTINGS (unified flow)
    return transitionTo(FLOW_STATES.CONFIGURE_SETTINGS);

  } catch (error) {
    log(`handleSwitchModeState error: ${error.message}`, 'VideoService', 'error');
    return transitionTo(FLOW_STATES.ERROR, { reason: error.message });
  }
}

/**
 * FILL_IMAGES State Handler - VIDEO FLOW (Service Alignment)
 * Uploads First Frame using generatedImageUrl
 * @param {Object} data - State data
 * @returns {Promise<void>}
 */
async function handleVideoFillImages(data) {
  log('FILL_IMAGES State [VIDEO]: Uploading First Frame', 'VideoService', 'info');
  
  const product = getCurrentProduct();
  if (!product) return transitionTo(FLOW_STATES.ERROR, { reason: 'No product set' });
  
  // Data Hand-over Check
  if (!product.generatedImageUrl) {
      log('❌ Critical: Video mode requires generatedImageUrl (from previous Image generation)', 'VideoService', 'error');
      return transitionTo(FLOW_STATES.ERROR, { reason: 'Video mode requires generatedImageUrl' });
  }

  try {
      // Direct call to uploadStartFrame (skip "find image" search, use passed data)
      log('Using handed-over generatedImageUrl for Start Frame...', 'VideoService', 'info');
      await uploadStartFrame(product.generatedImageUrl);
      
      // Video only needs 1 frame (Start Frame) for Image-to-Video
      log('First Frame upload complete. Transitioning to FILL_PROMPT.', 'VideoService', 'info');
      
      // Artificial pause for human-like pacing
      await sleep(1500);
      
      return transitionTo(FLOW_STATES.FILL_PROMPT);
      
  } catch (error) {
      log(`handleVideoFillImages error: ${error.message}`, 'VideoService', 'error');
      if (incrementRetry()) {
          await sleep(2000);
          return executeState(FLOW_STATES.FILL_IMAGES);
      }
      return transitionTo(FLOW_STATES.ERROR, { reason: error.message });
  }
}

/**
 * WAIT_VIDEO_RESULT State Handler
 * Poll for generated video and extract URL
 * @param {Object} data - State data
 * @returns {Promise<void>}
 */
async function handleVideoWaitResult(data) {
  log('WAIT_VIDEO_RESULT State: Waiting for video generation', 'VideoService', 'info');

  const startTime = Date.now();
  const timeout = 180000; // 180 seconds (3 min) max
  const pollInterval = 5000; // Check every 5 seconds

  // Keep-alive: Send heartbeat to background script
  const keepAliveInterval = setInterval(() => {
    try {
        chrome.runtime.sendMessage({ action: 'PING', source: 'VideoService' })
            .catch(() => {}); // Ignore errors if background is restarting
    } catch (e) { /* ignore */ }
  }, 20000); // Every 20s

  // Initial wait (generation takes time to start)
  await sleep(3000);

  try {
      while (Date.now() - startTime < timeout) {
        // Check stop flag
        if (await checkStop()) {
          clearInterval(keepAliveInterval);
          return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
        }

        const elapsed = Math.floor((Date.now() - startTime) / 1000);
        log(`Polling for generated video... (${elapsed}s)`, 'VideoService', 'debug');

        // Try to find the generated video
        const resultVideo = await findElement(VIDEO_SELECTORS.generatedVideo, { timeout: 1000, visible: false });

        if (resultVideo && isValidGeneratedVideo(resultVideo)) {
          const src = resultVideo.src || resultVideo.currentSrc || resultVideo.getAttribute('src');

          log('✅ Generated video found!', 'VideoService', 'info', {
            videoUrl: src.substring(0, 100),
            selector: src.includes('/video/') ? 'video storage URL' : 'fallback'
          });

          // Success! Extract URLs and send to background
          const flowProjectUrl = window.location.href;
          const generatedVideoUrl = src;

          // Get current product
          const product = getCurrentProduct();

          log('Sending video result to background', 'VideoService', 'info', {
            productId: product?.id,
            flowProjectUrl,
            generatedVideoUrl: generatedVideoUrl.substring(0, 100)
          });

          // Small celebration pause (human would look at result)
          await sleep(1500 + Math.random() * 2000);

          log('Transitioning to COMPLETED with video URLs', 'VideoService', 'info', {
            productId: product?.id,
            productName: product?.name?.substring(0, 30),
            flowProjectUrl: flowProjectUrl?.substring(0, 50),
            generatedVideoUrl: generatedVideoUrl?.substring(0, 50)
          });

          // Clear keep-alive interval
          clearInterval(keepAliveInterval);

          // Record video mode completion for next flow normalization
          window.localStorage.setItem('lastFlowMode', 'video');
          log('Video flow completed - set lastFlowMode flag', 'VideoService', 'debug');

          // Transition to COMPLETED
          // Changed: generatedVideoUrl -> videoUrl to match background.js field expectation
          return transitionTo(FLOW_STATES.COMPLETED, {
            flowProjectUrl,
            videoUrl: generatedVideoUrl
          });
        }

        // Wait before next poll
        await sleep(pollInterval);
      }

      // Timeout reached
      log('Video generation timeout', 'VideoService', 'error');
      clearInterval(keepAliveInterval);
      return transitionTo(FLOW_STATES.ERROR, { reason: 'Video generation timeout (3 min)' });

  } catch (error) {
    log(`handleVideoWaitResult error: ${error.message}`, 'VideoService', 'error');
    clearInterval(keepAliveInterval);
    return transitionTo(FLOW_STATES.ERROR, { reason: error.message });
  }
}

// ============================================================================
// EXPORTS - Expose via window for content script context
// ============================================================================

window.VideoService = {
  // Selectors
  VIDEO_SELECTORS,
  
  // Validation
  isValidGeneratedVideo,
  
  // Mode & Upload
  switchMode,
  uploadStartFrame,
  
  // Configuration
  configureVideoSettings,
  
  // State Handlers
  handleVideoStart: handleVideoStartState,
  handleSwitchMode: handleSwitchModeState,
  handleVideoFillImages,
  handleVideoWaitResult
};

log('VideoService initialized', 'VideoService', 'info');
