/**
 * Google Flow: Image Generation Service
 *
 * Handles Text-to-Image flow exclusively
 * - Fill images (Character + Product)
 * - Fill prompt
 * - Configure settings (Portrait mode)
 * - Generate & Poll for result
 *
 * @author Claude (Oracle Framework)
 * @date 2026-01-13 (Phase 2: Service Isolation)
 */

// ============================================================================
// IMAGE-SPECIFIC SELECTORS
// ============================================================================

const IMAGE_SELECTORS = {
  // Prompt input
  promptInput: [
    'textarea#PINHOLE_TEXT_AREA_ELEMENT_ID',
    'textarea[placeholder*="Generate an image"]',
    'textarea.sc-e586993-0',
    'textarea'
  ],

  // Generate button (arrow_forward icon for Image mode)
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
  ],

  // Tune icon (settings)
  tuneIcon: [
    'button:has(i)',
    'i.google-symbols',
    'i.material-icons',
    '[aria-haspopup="dialog"]'
  ],

  // Generated image result
  generatedImage: [
    'img[alt^="Flow Image:"]',
    'img[src*="storage.googleapis.com/ai-sandbox-videofx"]',
    '[role="img"]',
    'img[alt]',
    'img[src*="storage"]',
    'img[src*="google"]',
    'img'
  ],

  // Loading indicator
  loadingIndicator: [
    '.loading',
    '.spinner',
    '[class*="loading"]',
    '[class*="spinner"]',
    'progress'
  ]
};

// ============================================================================
// STATE TRACKING - Image Upload Progress
// ============================================================================

function getUploadedImages() {
  try {
    const stored = sessionStorage.getItem(window.FlowSchema.STORAGE_KEYS.IMAGE_UPLOAD);
    if (stored) return JSON.parse(stored);
  } catch (error) {
    log('Failed to parse upload state', 'ImageService', 'warn', { error: error.message });
  }
  return { character: false, product: false };
}

function setUploadedImages(state) {
  try {
    sessionStorage.setItem(window.FlowSchema.STORAGE_KEYS.IMAGE_UPLOAD, JSON.stringify(state));
    log('Upload state saved', 'ImageService', 'debug', state);
  } catch (error) {
    log('Failed to save upload state', 'ImageService', 'warn', { error: error.message });
  }
}

function clearUploadState() {
  try {
    sessionStorage.removeItem(window.FlowSchema.STORAGE_KEYS.IMAGE_UPLOAD);
    log('Upload state cleared', 'ImageService', 'debug');
  } catch (error) {
    log('Failed to clear upload state', 'ImageService', 'warn', { error: error.message });
  }
}

// ============================================================================
// IMAGE VALIDATION
// ============================================================================

/**
 * Validate that an image element is a valid generated result
 * @param {HTMLImageElement} img - Image element to validate
 * @returns {boolean}
 */
function isValidGeneratedImage(img) {
  if (!img) return false;

  const src = img.src || img.currentSrc || img.getAttribute('src') || '';
  const alt = img.alt || '';
  const width = img.naturalWidth || img.width || 0;
  const height = img.naturalHeight || img.height || 0;

  // Size filter: must be > 100px
  if (width < 100 || height < 100) {
    log('⚠️ Image too small, skipping', 'ImageService', 'debug', { width, height });
    return false;
  }

  // Explicit Google logo check
  if (alt.toLowerCase().includes('google') && src.includes('logo')) {
    log('❌ Image is Google logo, skipping', 'ImageService', 'debug', {
      alt: alt.substring(0, 30),
      src: src.substring(0, 50)
    });
    return false;
  }

  // Exclude: placeholder, data URLs, empty
  if (!src || src.includes('placeholder') || src.startsWith('data:')) {
    log('⚠️ Image is placeholder or data URL, skipping', 'ImageService', 'debug', { src: src.substring(0, 50) });
    return false;
  }

  // Exclude: logo images
  if (src.toLowerCase().includes('logo') || alt.toLowerCase().includes('logo')) {
    log('❌ Image is logo, skipping', 'ImageService', 'debug');
    return false;
  }

  // Success: valid image
  return true;
}

// ============================================================================
// SETTINGS CONFIGURATION (Portrait Mode for Image)
// ============================================================================

/**
 * Configure Google Flow settings for Image Generation
 * - Aspect Ratio → Portrait (9:16)
 * - Output per prompt → 1
 * @returns {Promise<boolean>}
 */
async function configureImageSettings() {
  log('Configuring Google Flow settings for Image Gen...', 'ImageService', 'info');

  try {
    await randomMouseWander(1, 2);

    // Step 1: Click tune icon
    log('Step 1: Clicking tune icon to open settings panel', 'ImageService', 'debug');
    
    const textarea = document.querySelector('#PINHOLE_TEXT_AREA_ELEMENT_ID');
    let tuneIcon = null;

    if (textarea) {
      const allSettingsButtons = document.querySelectorAll('button[aria-haspopup="dialog"]');
      let closestDistance = Infinity;
      const textareaRect = textarea.getBoundingClientRect();

      for (const btn of allSettingsButtons) {
        const icon = btn.querySelector('i');
        if (icon && icon.textContent?.includes('tune')) {
          const btnRect = btn.getBoundingClientRect();
          const distance = Math.abs(btnRect.top - textareaRect.top);

          if (distance < closestDistance && distance < 500) {
            closestDistance = distance;
            tuneIcon = btn;
          }
        }
      }
    }

    if (tuneIcon) {
      await humanClick(tuneIcon);
      await sleep(500 + Math.random() * 500);
    }

    await sleep(800 + Math.random() * 400);

    // Step 2: Configure Aspect Ratio → Portrait
    log('Step 2: Setting Aspect Ratio to Portrait', 'ImageService', 'debug');
    
    const allButtons = document.getElementsByTagName('button');
    let aspectRatioButton = null;

    for (const btn of allButtons) {
      const text = btn.textContent || '';
      if (text.includes('Aspect Ratio') || (text.includes('Ratio') && text.includes('16:9'))) {
        aspectRatioButton = btn;
        break;
      }
    }

    if (aspectRatioButton) {
      await humanClick(aspectRatioButton);
      await sleep(500 + Math.random() * 300);

      // Select Portrait option (index 1)
      for (let i = 0; i < 15; i++) {
        await sleep(200);
        const options = document.querySelectorAll('[role="option"]');

        if (options.length >= 2) {
          const portraitOption = options[1];
          await humanClick(portraitOption);
          await sleep(400 + Math.random() * 300);
          break;
        }
      }

      await thinkingPause(500, 1200);
    }

    // Step 3: Configure Output per prompt → 1
    log('Step 3: Setting Output per prompt to 1', 'ImageService', 'debug');
    
    let outputButton = null;
    for (const btn of allButtons) {
      const text = btn.textContent || '';
      if (text.includes('Outputs per prompt') || (text.includes('Outputs') && text.includes('prompt'))) {
        outputButton = btn;
        break;
      }
    }

    if (outputButton) {
      await humanClick(outputButton);
      await sleep(500 + Math.random() * 300);

      // Select "1" option (index 0)
      for (let i = 0; i < 15; i++) {
        await sleep(200);
        const options = document.querySelectorAll('[role="option"]');

        if (options.length >= 1) {
          const optionOne = options[0];
          await humanClick(optionOne);
          await sleep(400 + Math.random() * 300);
          break;
        }
      }

      await thinkingPause(500, 1200);
    }

    log('Image settings configuration completed', 'ImageService', 'info');
    return true;

  } catch (error) {
    log(`Settings configuration failed: ${error.message}`, 'ImageService', 'error', {
      error: error.message,
      stack: error.stack
    });
    return false;
  }
}

// ============================================================================
// IMAGE SERVICE - State Handlers
// ============================================================================

/**
 * Handle START State (Image Mode)
 * Click "New Project" and navigate to project page
 */
async function handleImageStart(data) {
  log('START State [IMAGE]: Starting new project sequence', 'ImageService', 'info');

  clearUploadState();

  try {
    if (await checkStop()) return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });

    await randomMouseWander(2, 3);

    // Find "New Project" button
    const newProjectBtn = await _findNewProjectButton();

    if (!newProjectBtn) {
      log('New Project button not found', 'ImageService', 'error');
      if (incrementRetry()) {
        await sleep(2000);
        return executeState(FLOW_STATES.START);
      }
      return transitionTo(FLOW_STATES.ERROR, { reason: 'New Project button not found' });
    }

    log('New Project button found', 'ImageService', 'info');

    newProjectBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await sleep(500 + Math.random() * 500);
    await hoverBeforeClick(newProjectBtn, 300, 700);
    await thinkingPause(1500, 3000);
    await humanClick(newProjectBtn);

    log('Button clicked, waiting for navigation...', 'ImageService', 'info');
    await sleep(5000);

    log('Transitioning to FILL_IMAGES', 'ImageService', 'info');
    return transitionTo(FLOW_STATES.FILL_IMAGES);

  } catch (error) {
    log(`handleImageStart error: ${error.message}`, 'ImageService', 'error');
    return transitionTo(FLOW_STATES.ERROR, { reason: error.message });
  }
}

/**
 * Handle FILL_IMAGES State
 * Upload character image and product image
 */
async function handleFillImages(data) {
  log('FILL_IMAGES State: Uploading images', 'ImageService', 'info');

  if (await checkStop()) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
  }

  const product = getCurrentProduct();
  if (!product) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'No product set' });
  }

  const uploadedImages = getUploadedImages();
  log('Current upload state', 'ImageService', 'debug', uploadedImages);

  await randomScroll();
  await sleep(500 + Math.random() * 1000);

  // Upload Character Image
  if (product.characterImageUrl && !uploadedImages.character) {
    log('Uploading character image...', 'ImageService', 'info');

    try {
      await uploadImageViaAddButton(product.characterImageUrl, 'character', 0);
      uploadedImages.character = true;
      setUploadedImages(uploadedImages);
      log('Character image upload marked complete', 'ImageService', 'info');
    } catch (error) {
      log(`Character image upload failed: ${error.message}`, 'ImageService', 'error');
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
    log('Waiting for new add button...', 'ImageService', 'debug');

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
      log('No new add button appeared', 'ImageService', 'warn');
    }

    // Upload Product Image
    log('Uploading product image...', 'ImageService', 'info');

    try {
      await uploadImageViaAddButton(product.imageUrl, 'product', 0);
      uploadedImages.product = true;
      setUploadedImages(uploadedImages);
      log('Product image upload marked complete', 'ImageService', 'info');
    } catch (error) {
      log(`Product image upload failed: ${error.message}`, 'ImageService', 'error');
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
 * Handle FILL_PROMPT State
 * Type/paste image prompt into textarea
 */
async function handleFillPrompt(data) {
  log('FILL_PROMPT State: Filling prompt', 'ImageService', 'info');

  if (await checkStop()) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
  }

  const product = getCurrentProduct();
  if (!product || !product.imagePrompt) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'No image prompt available' });
  }

  log('Prompt details', 'ImageService', 'debug', {
    promptLength: product.imagePrompt.length,
    promptPreview: product.imagePrompt.substring(0, 100)
  });

  await randomMouseWander(2, 3);

  const promptInput = await findElement(IMAGE_SELECTORS.promptInput, { timeout: 10000 });

  if (!promptInput) {
    log('Prompt textarea not found', 'ImageService', 'error');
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
  await humanTypePaste(promptInput, product.imagePrompt);
  await sleep(500 + Math.random() * 500);
  await randomScroll();
  await thinkingPause(800, 2000);

  transitionTo(FLOW_STATES.GENERATE);
}

/**
 * Handle GENERATE State
 * Click generate button
 */
async function handleImageGenerate(data) {
  log('GENERATE State [IMAGE]: Clicking generate button', 'ImageService', 'info');

  if (await checkStop()) {
    return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
  }

  await randomMouseWander(1, 2);

  let generateBtn = _findGenerateButtonNearTextarea();

  if (!generateBtn) {
    log('Generate button not found near textarea, trying global search...', 'ImageService', 'warn');
    generateBtn = await findElement(IMAGE_SELECTORS.generateButton, {
      timeout: 5000,
      iconText: 'arrow_forward'
    });
  }

  if (!generateBtn) {
    log('Generate button not found', 'ImageService', 'error');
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

  log('Generate button clicked, transitioning to WAIT_RESULT', 'ImageService', 'info');
  transitionTo(FLOW_STATES.WAIT_RESULT);
}

/**
 * Handle WAIT_RESULT State (Image Mode)
 * Poll for generated image and extract URL
 */
async function handleImageWaitResult(data) {
  log('WAIT_RESULT State [IMAGE]: Waiting for image generation', 'ImageService', 'info');

  const startTime = Date.now();
  const timeout = 180000; // 3 min
  const pollInterval = 5000;

  const keepAliveInterval = setInterval(() => {
    try {
      chrome.runtime.sendMessage({ action: 'PING', source: 'ImageService' }).catch(() => {});
    } catch (e) { /* ignore */ }
  }, 20000);

  await sleep(3000);

  try {
    while (Date.now() - startTime < timeout) {
      if (await checkStop()) {
        return transitionTo(FLOW_STATES.ERROR, { reason: 'Stop requested' });
      }

      const elapsed = Math.floor((Date.now() - startTime) / 1000);
      log(`Polling for generated image... (${elapsed}s)`, 'ImageService', 'debug');

      const resultImg = await findElement(IMAGE_SELECTORS.generatedImage, { timeout: 1000, visible: false });

      if (resultImg && isValidGeneratedImage(resultImg)) {
        const src = resultImg.src || resultImg.currentSrc || resultImg.getAttribute('src');

        log('✅ Generated image found!', 'ImageService', 'info', {
          imageUrl: src.substring(0, 100)
        });

        const flowProjectUrl = window.location.href;
        const generatedImageUrl = src;
        const product = getCurrentProduct();

        log('Sending result to background', 'ImageService', 'info', {
          productId: product?.id,
          flowProjectUrl,
          generatedImageUrl: generatedImageUrl.substring(0, 100)
        });

        await sleep(1500 + Math.random() * 2000);

        clearInterval(keepAliveInterval);

        return transitionTo(FLOW_STATES.COMPLETED, {
          flowProjectUrl,
          generatedImageUrl
        });
      }

      await sleep(pollInterval);
    }
  } finally {
    clearInterval(keepAliveInterval);
  }

  log('Image generation timeout', 'ImageService', 'error');
  transitionTo(FLOW_STATES.ERROR, { reason: 'Image generation timeout' });
}

// ============================================================================
// HELPER: Find Generate Button Near Textarea
// ============================================================================

function _findGenerateButtonNearTextarea() {
  const selectors = [
    '.sc-408537d4-1 .sc-c177465c-1.sc-408537d4-2',
    '.sc-408537d4-1 button.sc-c177465c-1',
    '.eiHkev button:has(i.google-symbols)',
    'button:has(i.google-symbols)'
  ];

  for (const selector of selectors) {
    const btn = document.querySelector(selector);
    if (!btn) continue;

    const icon = btn.querySelector('i.google-symbols, i.material-icons');
    const iconText = icon?.textContent || '';

    if (iconText.includes('arrow_forward')) {
      return btn;
    }
  }

  return null;
}

// ============================================================================
// EXPORTS (Browser Environment)
// ============================================================================

if (typeof window !== 'undefined') {
  window.ImageService = {
    handleImageStart,
    handleFillImages,
    handleFillPrompt,
    handleImageGenerate,
    handleImageWaitResult,
    configureImageSettings,
    isValidGeneratedImage,
    IMAGE_SELECTORS
  };
  
  log('Image Service loaded', 'ImageService', 'info');
}
