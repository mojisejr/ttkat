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
    'button:has(span:contains("Text to Video"))'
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
 * Uses the same add button mechanism but ensures we are in Frames to Video mode first
 * @param {string} imageUrl - URL of the start frame image
 * @returns {Promise<void>}
 */
async function uploadStartFrame(imageUrl) {
   log('Uploading Start Frame for Video (Frames to Video)...', 'VideoService', 'info');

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
          log('Existing image found in First Frame slot. Clearing it first...', 'VideoService', 'info');
          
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
                  log('Button transitioned to "ready" state (add icon present)', 'VideoService', 'info');
                  break;
              }
              
              if (i % 5 === 0) {
                  log(`Polling for button state transition... (${i}/30)`, 'VideoService', 'debug');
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
       log('Could not identify "First Frame" by text. Using positional logic (Index 0)', 'VideoService', 'info');
       targetIndex = 0;
   }
   
   log(`Targeting upload button at index ${targetIndex} for Start Frame`, 'VideoService', 'info');
   return uploadImageViaAddButton(imageUrl, 'start_frame', targetIndex);
}

// ============================================================================
// VIDEO SETTINGS CONFIGURATION
// ============================================================================

/**
 * Configure Video Settings (Veo 3.1 - Quality Selection)
 * Automates clicking Tune menu and selecting "Veo 3.1 - Quality" model
 * @returns {Promise<boolean>} - True if configured successfully
 */
async function configureVideoSettings() {
  log('CONFIGURE_VIDEO_SETTINGS: Selecting Veo 3.1 - Quality model', 'VideoService', 'info');

  try {
    // 1. Find Tune button (usually has text "Tune" or settings icon)
    const tuneButton = await findElement([
      'button:has-text("Tune")',
      'button:has(i:has-text("tune"))',
      'button[aria-label*="Tune"]',
      'button[aria-label*="Settings"]'
    ], { timeout: 5000 });

    if (!tuneButton) {
      log('Tune button not found, skipping video settings', 'VideoService', 'warn');
      return false;
    }

    log('Found Tune button, clicking...', 'VideoService', 'debug');
    await humanClick(tuneButton);
    await sleep(800 + Math.random() * 400); // Wait for menu animation

    // 2. Find "Veo 3.1 - Quality" option in the menu
    // Strategy: Look for text containing "Veo 3.1" AND "Quality"
    const qualityOptions = Array.from(document.querySelectorAll('button, [role="option"], [role="menuitem"]'))
      .filter(el => {
        const text = el.textContent || '';
        return text.includes('Veo 3.1') && text.includes('Quality');
      });

    if (qualityOptions.length === 0) {
      log('Veo 3.1 - Quality option not found in menu', 'VideoService', 'warn');
      // Try closing the menu
      await humanClick(tuneButton);
      return false;
    }

    const qualityOption = qualityOptions[0];
    log(`Found "${qualityOption.textContent.trim()}", selecting...`, 'VideoService', 'info');
    await humanClick(qualityOption);
    await sleep(1000 + Math.random() * 500); // Wait for selection to apply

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

          // Transition to COMPLETED
          return transitionTo(FLOW_STATES.COMPLETED, {
            flowProjectUrl,
            generatedVideoUrl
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
  handleVideoWaitResult
};

log('VideoService initialized', 'VideoService', 'info');
