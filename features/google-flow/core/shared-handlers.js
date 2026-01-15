/**
 * Google Flow: Shared State Handlers
 * 
 * These handlers are used by BOTH Image and Video flows
 * because they represent common pipeline steps
 * 
 * Pipeline: START → FILL_IMAGES → FILL_PROMPT → GENERATE → WAIT_RESULT
 * 
 * @author Claude (Oracle Framework)
 * @date 2026-01-13 (Recovery Phase)
 * @update 2026-01-14 (Phase 5: Centralize Selectors for Independence)
 * @update 2026-01-14 (Phase 6 Recovery: Mode-Strict Data Mapping - Video uses generatedImageUrl)
 */

// Dependencies: Assumes window.sleep, window.log, window.findElement, etc. are loaded
// These functions come from core/utils.js, core/dom.js, and flow-content-script.js

// ============================================================================
// SHARED SELECTORS (Used by All Flows)
// ============================================================================

const SHARED_SELECTORS = {
  // Prompt input (works for both Image and Video)
  promptInput: [
    'textarea#PINHOLE_TEXT_AREA_ELEMENT_ID',
    'textarea[placeholder*="Generate"]',
    'textarea.sc-e586993-0',
    'textarea'
  ],

  // Generate button (arrow_forward icon)
  generateButton: [
    'button:has(i.google-symbols)',
    'i.google-symbols',
    'button[type="submit"]',
    'button'
  ],

  // Add button for image upload
  addButton: [
    'button:has(i.google-symbols)',
    'i.google-symbols',
    'button.sc-d02e9a37-1',
    'button'
  ]
};

// ============================================================================
// SHARED HANDLER: FILL_IMAGES
// ============================================================================

/**
 * Handle FILL_IMAGES State (Mode-Aware)
 * - Image Mode: Upload 2 images (character + product)
 * - Video Mode: Upload 1 image (First Frame only)
 * Works for BOTH Image and Video modes
 */
async function handleFillImages(data) {
  const mode = getCurrentMode();
  log(`FILL_IMAGES State: Uploading images (Mode: ${mode})`, 'SharedHandlers', 'info');

  if (await checkStop()) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
  }

  const product = getCurrentProduct();
  if (!product) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'No product set' });
  }

  const uploadedImages = window.FlowSchema.getUploadedImages();
  log('Current upload state', 'SharedHandlers', 'debug', uploadedImages);

  await randomScroll();
  await sleep(500 + Math.random() * 1000);

  // VIDEO MODE: Upload only First Frame (single image)
  if (mode === 'video') {
    // Data Integrity Check: Video MUST use generatedImageUrl
    if (!product.generatedImageUrl) {
      log('[Video Mode] ERROR: No generatedImageUrl found - cannot proceed', 'SharedHandlers', 'error', {
        hasCharacterImage: !!product.characterImageUrl,
        hasImageUrl: !!product.imageUrl
      });
      return transitionTo(FLOW_STATES.ERROR, { 
        reason: 'Video mode requires generatedImageUrl (from previous Image generation)' 
      });
    }

    // UI State Verification: Check for swap_horiz button (confirms Frames to Video UI)
    log('[Video Mode] Verifying UI state (checking for swap_horiz button)...', 'SharedHandlers', 'debug');
    const swapButton = await findElement('button:has(i.google-symbols)', { 
      timeout: 3000, 
      iconText: 'swap_horiz' 
    });
    
    if (!swapButton) {
      log('[Video Mode] WARNING: swap_horiz button not found - may not be in Frames to Video UI', 'SharedHandlers', 'warn');
      // Continue anyway but log for debugging
    } else {
      log('[Video Mode] UI verification passed: swap_horiz button found', 'SharedHandlers', 'info');
    }

    if (!uploadedImages.firstFrame) {
      log('[Video Mode] Uploading First Frame (generatedImageUrl)...', 'SharedHandlers', 'info', {
        imageUrl: product.generatedImageUrl.substring(0, 80)
      });

      try {
        // Use generatedImageUrl for Video Mode (First Frame)
        // 🔧 FIX v4.0: Use VideoService.uploadStartFrame (Targeted Slot Logic) instead of direct index 0
        log('[Video Mode] Delegating upload to VideoService.uploadStartFrame...', 'SharedHandlers', 'debug');
        await window.VideoService.uploadStartFrame(product.generatedImageUrl);
        
        uploadedImages.firstFrame = true;
        window.FlowSchema.setUploadedImages(uploadedImages);
        log('[Video Mode] First Frame upload marked complete', 'SharedHandlers', 'info');
      } catch (error) {
        log(`[Video Mode] First Frame upload failed: ${error.message}`, 'SharedHandlers', 'error');
        if (incrementRetry()) {
          await sleep(2000);
          return executeState(FLOW_STATES.FILL_IMAGES);
        }
        return transitionTo(FLOW_STATES.ERROR, { reason: 'First Frame upload failed' });
      }
    }

    // CRITICAL: Terminate immediately after first frame upload (Video only needs 1 image)
    await sleep(1000 + Math.random() * 1500);
    log('[Video Mode] First Frame upload complete, proceeding to FILL_PROMPT', 'SharedHandlers', 'info');
    return transitionTo(FLOW_STATES.FILL_PROMPT);
  }

  // IMAGE MODE: Upload 2 images (character + product)
  if (product.characterImageUrl && !uploadedImages.character) {
    log('[Image Mode] Uploading character image...', 'SharedHandlers', 'info');

    try {
      await uploadImageViaAddButton(product.characterImageUrl, 'character', 0);
      uploadedImages.character = true;
      window.FlowSchema.setUploadedImages(uploadedImages);
      log('[Image Mode] Character image upload marked complete', 'SharedHandlers', 'info');
    } catch (error) {
      log(`[Image Mode] Character image upload failed: ${error.message}`, 'SharedHandlers', 'error');
      if (incrementRetry()) {
        await sleep(2000);
        return executeState(FLOW_STATES.FILL_IMAGES);
      }
      return transitionTo(FLOW_STATES.ERROR, { reason: 'Character image upload failed' });
    }
  }

  await sleep(1000 + Math.random() * 2000);
  await randomMouseWander(1, 2);

  // Wait for new add button after character upload
  if (product.imageUrl && !uploadedImages.product) {
    log('[Image Mode] Waiting for new add button...', 'SharedHandlers', 'debug');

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

    if (!newAddButtonFound) {
      log('[Image Mode] No new add button appeared', 'SharedHandlers', 'warn');
    }

    // Upload Product Image
    log('[Image Mode] Uploading product image...', 'SharedHandlers', 'info');

    try {
      await uploadImageViaAddButton(product.imageUrl, 'product', 0);
      uploadedImages.product = true;
      window.FlowSchema.setUploadedImages(uploadedImages);
      log('[Image Mode] Product image upload marked complete', 'SharedHandlers', 'info');
    } catch (error) {
      log(`[Image Mode] Product image upload failed: ${error.message}`, 'SharedHandlers', 'error');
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

// ============================================================================
// SHARED HANDLER: FILL_PROMPT
// ============================================================================

/**
 * Handle FILL_PROMPT State
 * Type/paste prompt into textarea
 * Works for BOTH Image and Video modes
 */
async function handleFillPrompt(data) {
  const mode = getCurrentMode();
  log(`FILL_PROMPT State: Filling prompt (Mode: ${mode})`, 'SharedHandlers', 'info');

  if (await checkStop()) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
  }

  const product = getCurrentProduct();
  
  // 🔧 FIX v3.0: Mode-Strict Prompt Selection & Serialization
  let prompt = '';
  
  if (mode === 'video') {
      const videoPromptRaw = product?.videoPrompt;
      if (!videoPromptRaw) {
          return transitionTo(FLOW_STATES.ERROR, { reason: 'No videoPrompt available' });
      }
      // Ensure JSON is stringified for Video Mode
      if (typeof videoPromptRaw === 'object') {
          try {
              prompt = JSON.stringify(videoPromptRaw);
              log('Serialized videoPrompt JSON object', 'SharedHandlers', 'debug');
          } catch (e) {
              log('Failed to stringify videoPrompt', 'SharedHandlers', 'error');
              return transitionTo(FLOW_STATES.ERROR, { reason: 'Invalid videoPrompt JSON' });
          }
      } else {
          prompt = String(videoPromptRaw); // Trust string input if already stringified
      }
  } else {
      // Image Mode
      prompt = product?.imagePrompt;
  }

  if (!product || !prompt) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'No prompt available' });
  }

  log('Prompt details', 'SharedHandlers', 'debug', {
    mode: mode,
    promptLength: prompt.length,
    promptPreview: prompt.substring(0, 100)
  });

  await randomMouseWander(2, 3);

  // Use centralized selectors
  const promptInput = await findElement(SHARED_SELECTORS.promptInput, { timeout: 10000 });

  if (!promptInput) {
    log('Prompt textarea not found', 'SharedHandlers', 'error');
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
  await humanTypePaste(promptInput, prompt);
  await sleep(500 + Math.random() * 500);
  await randomScroll();
  await thinkingPause(800, 2000);

  transitionTo(FLOW_STATES.GENERATE);
}

// ============================================================================
// SHARED HANDLER: GENERATE
// ============================================================================

/**
 * Helper: Find generate button near textarea
 */
function _findGenerateButtonNearTextarea() {
  const textareas = document.querySelectorAll('textarea#PINHOLE_TEXT_AREA_ELEMENT_ID, textarea[placeholder*="Generate"]');
  
  for (const textarea of textareas) {
    let parent = textarea.parentElement;
    for (let i = 0; i < 5 && parent; i++) {
      const iconElements = parent.querySelectorAll('i.google-symbols');
      for (const icon of iconElements) {
        if (icon.textContent?.trim() === 'arrow_forward') {
          const button = icon.closest('button');
          if (button && button.offsetParent !== null) {
            return button;
          }
        }
      }
      parent = parent.parentElement;
    }
  }
  return null;
}

/**
 * Handle GENERATE State
 * Click generate button
 * Works for BOTH Image and Video modes
 */
async function handleGenerate(data) {
  log('GENERATE State: Clicking generate button', 'SharedHandlers', 'info', { mode: data?.mode || 'image' });

  if (await checkStop()) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
  }

  await randomMouseWander(1, 2);

  let generateBtn = _findGenerateButtonNearTextarea();

  if (!generateBtn) {
    log('Generate button not found near textarea, trying global search...', 'SharedHandlers', 'warn');
    generateBtn = await findElement(SHARED_SELECTORS.generateButton, {
      timeout: 5000,
      iconText: 'arrow_forward'
    });
  }

  if (!generateBtn) {
    log('Generate button not found', 'SharedHandlers', 'error');
    if (incrementRetry()) {
      await sleep(2000);
      return executeState(FLOW_STATES.GENERATE);
    }
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Generate button not found' });
  }

  generateBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
  await sleep(500 + Math.random() * 500);
  await hoverBeforeClick(generateBtn, 400, 800);
  await thinkingPause(1500, 3500);
  await randomScroll();
  await sleep(300 + Math.random() * 500);
  await humanClick(generateBtn);
  await sleep(1000 + Math.random() * 1000);

  log('Generate button clicked, transitioning to WAIT_RESULT', 'SharedHandlers', 'info');
  transitionTo(FLOW_STATES.WAIT_RESULT);
}

// ============================================================================
// EXPORTS - Global Scope
// ============================================================================

if (typeof window !== 'undefined') {
  window.SharedHandlers = {
    handleFillImages,
    handleFillPrompt,
    handleGenerate,
    SHARED_SELECTORS
  };
  
  log('SharedHandlers loaded (FILL_IMAGES, FILL_PROMPT, GENERATE + Selectors)', 'SharedHandlers', 'info');
}
