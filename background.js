// =====================================================
// Background Service Worker
// =====================================================

// Import core utilities (factory function style)
importScripts(
  'core/logger.js',
  'core/storage.js',
  'core/dom.js'
);

console.log('[Background] Service worker initializing...');

// Note: STORAGE_KEYS, storageGet, storageSet, createLogger are loaded from core/
// Note: No persistent logging - console only for performance

// =====================================================
// FLOW AUTOMATION STATE (Feature C - Phase 4)
// =====================================================

/**
 * Phase 4: Content Script Heartbeat Configuration
 * Constants for heartbeat check with exponential backoff retry
 */
const HEARTBEAT_CONFIG = {
  maxRetries: 5,
  initialDelay: 500,    // 500ms initial wait
  maxDelay: 3000,       // 3s max delay
  timeout: 10000        // 10s total timeout
};

/**
 * Flow Automation Controller
 * Manages Google Flow project creation automation
 */

let flowAutomationState = {
  isRunning: false,
  queue: [],
  current: null,
  completed: [],
  errors: []
};

/**
 * Video Automation State (Feature D)
 */
let videoAutomationState = {
  isRunning: false,
  queue: [],
  current: null,
  completed: [],
  errors: []
};

// Alarm names
// Alarm names
const ALARM_NAME_NEXT_PRODUCT = 'flow_next_product_alarm';
const ALARM_NAME_NEXT_VIDEO_PRODUCT = 'video_next_product_alarm';


/**
 * Handle START_FLOW_AUTOMATION message
 * @param {Object} message - Message with products array
 * @param {Function} sendResponse - Response callback
 */
async function handleStartFlowAutomation(message, sendResponse) {
  console.log('[FlowController] Starting Flow automation...');

  try {
    const products = message.products || [];

    console.log('[FlowController] ========== AUTOMATION START ==========');
    console.log('[FlowController] Received products:', products.length);
    console.log('[FlowController] Product details:', products.map(p => ({
      id: p.id,
      name: p.name?.substring(0, 30),
      hasPrompt: !!p.imagePrompt,
      hasCharacter: !!p.characterImageUrl,
      hasFlowUrl: !!p.flowProjectUrl
    })));

    // Filter products that need Flow projects
    const productsNeedingFlow = products.filter(p =>
      p.imagePrompt &&
      p.characterImageUrl &&
      !p.flowProjectUrl
    );

    console.log('[FlowController] Products needing flow:', productsNeedingFlow.length);
    console.log('[FlowController] Filtered products:', productsNeedingFlow.map(p => ({
      id: p.id,
      name: p.name
    })));
    console.log('[FlowController] =========================================');

    console.log(`[FlowController] Found ${productsNeedingFlow.length} products needing Flow projects`);

    if (productsNeedingFlow.length === 0) {
      sendResponse({
        success: true,
        message: '✅ All products already have Flow projects',
        total: 0,
        completed: 0
      });
      return;
    }

    // Clear any existing alarms
    chrome.alarms.clearAll();

    // Initialize automation state
    flowAutomationState = {
      isRunning: true,
      queue: productsNeedingFlow.map(p => p.id),
      current: null,
      completed: [],
      errors: []
    };

    // Start heartbeat to keep Service Worker alive
    chrome.alarms.create('flow_heartbeat', { periodInMinutes: 0.5 });

    // Save to storage
    await storageSet({
      [STORAGE_KEYS.FLOW_AUTOMATION]: flowAutomationState,
      [STORAGE_KEYS.STOP_FLOW]: false
    });

    // Notify side panel
    notifySidePanel('FLOW_AUTOMATION_STARTED', {
      total: productsNeedingFlow.length,
      queue: productsNeedingFlow.map(p => ({ id: p.id, name: p.name }))
    });

    sendResponse({
      success: true,
      message: `Starting Flow automation for ${productsNeedingFlow.length} products`,
      total: productsNeedingFlow.length
    });

    // Start processing first product
    await processNextFlowProduct();

  } catch (error) {
    console.error('[FlowController] Error starting automation:', error);
    sendResponse({
      success: false,
      error: error.message
    });
  }
}

/**
 * Process next product in queue
 */
async function processNextFlowProduct() {
  const state = await getFlowAutomationState();

  if (!state || !state.isRunning) {
    console.log('[FlowController] Automation not running');
    return;
  }

  if (state.queue.length === 0) {
    // All done
    await completeFlowAutomation();
    return;
  }

  // Get next product from queue
  const productId = state.queue[0];
  const products = await storageGet(STORAGE_KEYS.PRODUCTS);
  const productList = products[STORAGE_KEYS.PRODUCTS] || [];

  console.log('[FlowController] Looking for product:', productId);
  console.log('[FlowController] Available products in storage:', productList.map(p => ({
    id: p.id,
    name: p.name?.substring(0, 30)
  })));

  const product = productList.find(p => p.id === productId);

  if (!product) {
    console.error(`[FlowController] ❌ Product not found: ${productId}`);
    console.error(`[FlowController] Available product IDs:`, productList.map(p => p.id));
    // Skip and continue
    await skipFlowProduct(productId, 'Product not found');
    return;
  }

  console.log('[FlowController] ✓ Product found:', product.name);

  // Update current product
  await updateFlowAutomationState({
    current: productId
  });

  console.log(`[FlowController] Processing product: ${product.name || productId}`);

  // Notify side panel
  notifySidePanel('FLOW_PRODUCT_START', {
    productId: product.id,
    productName: product.name || 'Unknown',
    current: state.completed.length + 1,
    total: state.completed.length + state.queue.length
  });

  // Open Google Flow tab
  await openFlowTab(product);
}

/**
 * Phase 4: Ensure content script is ready with heartbeat check
 * Uses exponential backoff retry for reliability
 * @param {number} tabId - Tab ID to check
 * @returns {Promise<boolean>} True if ready, throws if failed
 */
async function ensureContentScriptReady(tabId) {
  console.log('[FlowController] Checking content script readiness', {
    tabId,
    maxRetries: HEARTBEAT_CONFIG.maxRetries
  });

  let delay = HEARTBEAT_CONFIG.initialDelay;
  let attempts = 0;
  const startTime = Date.now();

  while (attempts < HEARTBEAT_CONFIG.maxRetries) {
    attempts++;

    // Check timeout
    if (Date.now() - startTime > HEARTBEAT_CONFIG.timeout) {
      throw new Error('Content script readiness check timeout');
    }

    try {
      // Send ping message
      const response = await chrome.tabs.sendMessage(tabId, {
        action: 'PING',
        timestamp: Date.now()
      });

      if (response && response.pong === true) {
        console.log('[FlowController] ✓ Content script ready', {
          tabId,
          attempts,
          elapsedMs: Date.now() - startTime
        });
        return true;
      }

    } catch (error) {
      console.log('[FlowController] Ping failed', {
        tabId,
        attempt: attempts,
        error: error.message
      });

      // Wait before retry (exponential backoff)
      await new Promise(resolve => setTimeout(resolve, delay));

      // Increase delay (capped at maxDelay)
      delay = Math.min(delay * 1.5, HEARTBEAT_CONFIG.maxDelay);
    }
  }

  // All retries failed
  throw new Error(
    `Content script not ready after ${attempts} attempts. ` +
    `Please refresh the page and try again.`
  );
}

/**
 * Open Google Flow tab and start automation
 * 🔧 FIXED: Uses manifest content_scripts instead of duplicate injection
 * 🔧 FIXED: Scripts are loaded by manifest.json, we just send message
 * 🔧 PHASE 4: Uses heartbeat check instead of fixed wait
 * @param {Object} product - Product to process
 */
async function openFlowTab(product) {
  try {
    console.log('[FlowController] Opening Google Flow in current tab...');

    // 🔧 FIX 2026-01-06: Always CREATE a new tab instead of finding active one
    // background service worker (alarms) cannot rely on "active tab" existing
    const tab = await chrome.tabs.create({
      url: 'https://labs.google/fx/tools/flow',
      active: true
    });

    const activeTab = tab;
    console.log(`[FlowController] Created new tab: ${activeTab.id}`);

    // Wait for tab to load completely
    await waitForTabLoad(activeTab.id);

    // Phase 4: Use heartbeat check instead of fixed wait
    console.log('[FlowController] Waiting for content script readiness...');
    await ensureContentScriptReady(activeTab.id);

    // Content script is ready, send start message
    // Send START message with explicit IMAGE mode
    console.log('[FlowController] Sending START_FLOW_PROJECT (Image Mode)...');
    await chrome.tabs.sendMessage(activeTab.id, {
      action: 'START_FLOW_PROJECT',
      product: product,
      mode: 'image' // Explicit Image Mode - NO reuseProject flag
    });
    console.log('[FlowController] ✓ Message sent successfully');

  } catch (error) {
    console.error('[FlowController] Error opening Flow tab:', error, {
      productId: product.id,
      productName: product.name
    });

    // Notify user with helpful error message
    notifySidePanel('FLOW_PRODUCT_ERROR', {
      productId: product.id,
      productName: product.name || 'Unknown',
      error: error.message,
      suggestion: 'Try refreshing TikTok Studio and running again.'
    });

    // Skip this product
    await skipFlowProduct(product.id, error.message);
  }
}

// --------------------------------------------------------------------------
// CHAINED FLOW HANDLERS (New)
// --------------------------------------------------------------------------

/**
 * Handle FLOW_IMAGE_PARTIAL_COMPLETED
 * Saves the intermediate image URL but does NOT complete the product or move queue
 * This keeps the tab open for the Video phase
 */
async function handleFlowImagePartialCompleted(data) {
  const { productId, flowProjectUrl, generatedImageUrl } = data;
  console.log('[FlowController] Image Phase Completed (Chain Active):', productId);

  try {
    const products = await storageGet(STORAGE_KEYS.PRODUCTS);
    const productList = products[STORAGE_KEYS.PRODUCTS] || [];
    const product = productList.find(p => p.id === productId);

    if (product) {
      // Update with Image Data only
      if (flowProjectUrl) product.flowProjectUrl = flowProjectUrl;
      if (generatedImageUrl) product.generatedImageUrl = generatedImageUrl;
      
      product.flowStatus = 'image_completed_processing_video'; // Intermediate status

      await storageSet({
        [STORAGE_KEYS.PRODUCTS]: productList
      });

      console.log('[FlowController] Product updated with Image URL, waiting for Video...');
    
      // OPTIONAL: Notify side panel of progress
      notifySidePanel('FLOW_PRODUCT_UPDATE', { 
         productId, 
         status: 'Generating Video...',
         generatedImageUrl 
      });
    }
  } catch (error) {
    console.error('[FlowController] Error saving partial image state:', error);
  }
}

/**
 * Handle FLOW_PROJECT_COMPLETED message
 * @param {Object} data - Completion data
 */
async function handleFlowProjectCompleted(data) {
  console.log('[FlowController] Flow project completed:', data);

  const { productId, flowProjectUrl, generatedImageUrl, videoUrl } = data; // Added videoUrl

  try {
    // Update product
    const products = await storageGet(STORAGE_KEYS.PRODUCTS);
    const productList = products[STORAGE_KEYS.PRODUCTS] || [];
    const product = productList.find(p => p.id === productId);

    console.log('[FlowController] Completing product:', productId, product?.name);

    if (product) {
      // Always update with the latest results from Stage 1 & 2
      if (flowProjectUrl) product.flowProjectUrl = flowProjectUrl;
      if (generatedImageUrl) product.generatedImageUrl = generatedImageUrl;
      if (videoUrl) product.videoUrl = videoUrl; // Save Video URL

      product.flowCreatedAt = product.flowCreatedAt || Date.now();
      product.flowStatus = 'completed';

      await storageSet({
        [STORAGE_KEYS.PRODUCTS]: productList
      });

      console.log('[FlowController] Product updated successfully (COMPLETED)', {
        productId,
        hasUrl: !!product.flowProjectUrl,
        hasImage: !!product.generatedImageUrl,
        hasVideo: !!product.videoUrl
      });
    }

    // Update automation state
    const state = await getFlowAutomationState();
    const completed = [...state.completed, productId];
    const queue = state.queue.slice(1); // Remove first item

    await updateFlowAutomationState({
      queue: queue,
      completed: completed,
      current: null
    });

    // Notify side panel
    notifySidePanel('FLOW_PRODUCT_COMPLETED', {
      productId: productId,
      productName: product?.name || 'Unknown',
      flowProjectUrl: flowProjectUrl,
      generatedImageUrl: generatedImageUrl,
      videoUrl: videoUrl,
      completed: completed.length,
      total: completed.length + queue.length
    });

    // Process next product with alarm (to survive service worker suspension)
    if (queue.length > 0) {
      // 🔧 FIX 2026-01-06: Use chrome.alarms instead of sleep()
      // Service worker can be killed during long sleep() - alarms reliably wake it up
      const delay = _getHumanLikeDelay();
      const delayMinutes = delay / (1000 * 60);

      console.log(`[FlowController] Scheduling next product alarm in ${delayMinutes.toFixed(2)}m`);
      console.log(`[FlowController] Queue remaining: ${queue.length} products`);

      chrome.alarms.create(ALARM_NAME_NEXT_PRODUCT, {
        delayInMinutes: delayMinutes
      });

      // Calculate wake up time for UI countdown
      const wakeUpAt = Date.now() + delay;

      // Side panel notified of waiting with timestamp
      notifySidePanel('FLOW_WAITING', {
        delayMinutes: delayMinutes,
        wakeUpAt: wakeUpAt,
        remaining: queue.length
      });
    } else {
      await completeFlowAutomation();
    }

  } catch (error) {
    console.error('[FlowController] Error handling Flow completion:', error);
    await skipFlowProduct(productId, error.message);
  }
}

/**
 * Handle FLOW_PROJECT_ERROR message
 * @param {Object} data - Error data
 */
async function handleFlowProjectError(data) {
  console.error('[FlowController] Flow project error:', data);

  const { productId, error, failedState } = data;

  // Add to errors list
  const state = await getFlowAutomationState();
  const errors = [...state.errors, { productId, error, failedState, timestamp: Date.now() }];

  // Skip this product
  await skipFlowProduct(productId, error, errors);
}

/**
 * Skip current product and continue
 * @param {string} productId - Product ID to skip
 * @param {string} reason - Skip reason
 * @param {Array} errors - Updated errors list
 */
async function skipFlowProduct(productId, reason, errors = null) {
  console.log(`[FlowController] Skipping product ${productId}: ${reason}`);

  const state = await getFlowAutomationState();

  // Update errors
  if (!errors) {
    errors = [...state.errors, { productId, error: reason, timestamp: Date.now() }];
  }

  // Remove from queue
  const queue = state.queue.slice(1);

  await updateFlowAutomationState({
    queue: queue,
    errors: errors,
    current: null
  });

  // Notify side panel
  notifySidePanel('FLOW_PRODUCT_ERROR', {
    productId: productId,
    error: reason,
    completed: state.completed.length,
    total: state.completed.length + queue.length
  });

  // Close Flow tab
  await closeFlowTabs();

  // Process next or complete
  if (queue.length > 0) {
    console.log('[FlowController] Scheduling next product after skip (2s delay)...');
    
    // 2 seconds delay
    const delayMs = 2000;
    const delayMinutes = delayMs / (1000 * 60);
    
    chrome.alarms.create(ALARM_NAME_NEXT_PRODUCT, {
      delayInMinutes: delayMinutes
    });
    
    // Notify UI for countdown
    notifySidePanel('FLOW_WAITING', {
      delayMinutes: delayMinutes,
      wakeUpAt: Date.now() + delayMs,
      remaining: queue.length
    });
  } else {
    await completeFlowAutomation();
  }
}

/**
 * Complete Flow automation
 */
async function completeFlowAutomation() {
  console.log('[FlowController] Flow automation completed');

  const state = await getFlowAutomationState();

  flowAutomationState = {
    isRunning: false,
    queue: [],
    current: null,
    completed: state.completed || [],
    errors: state.errors || []
  };

  await updateFlowAutomationState({
    isRunning: false,
    queue: [],
    current: null
  });

  // Notify side panel
  notifySidePanel('FLOW_AUTOMATION_COMPLETED', {
    completed: state.completed.length,
    errors: state.errors.length,
    duration: Date.now() - (state.startTime || Date.now())
  });
}

/**
 * Handle STOP_FLOW_AUTOMATION message
 */
async function handleStopFlowAutomation(sendResponse) {
  console.log('[FlowController] Stopping Flow automation...');

  // Set stop flag
  await storageSet({
    [STORAGE_KEYS.STOP_FLOW]: true
  });

  // Update state
  flowAutomationState.isRunning = false;

  await updateFlowAutomationState({
    isRunning: false
  });

  // Notify content scripts
  const tabs = await chrome.tabs.query({ url: '*://labs.google/*' });
  for (const tab of tabs) {
    try {
      await chrome.tabs.sendMessage(tab.id, {
        action: 'STOP_FLOW_AUTOMATION'
      });
    } catch (e) {
      // Tab might be closed
    }
  }

  // Close Flow tabs
  await closeFlowTabs();

  // Notify side panel
  notifySidePanel('FLOW_AUTOMATION_STOPPED', {
    completed: flowAutomationState.completed.length,
    remaining: flowAutomationState.queue.length
  });

  // Stop heartbeat
  chrome.alarms.clear('flow_heartbeat');
  chrome.alarms.clear(ALARM_NAME_NEXT_PRODUCT);

  sendResponse({ success: true });
}

// =====================================================
// HELPER FUNCTIONS
// =====================================================

/**
 * Get human-like delay between products
 * 80% normal (2-3 min), 20% long pause (5-10 min)
 * Helps avoid Google Flow rate limit detection by simulating human behavior
 * @returns {number} Delay in milliseconds
 */
function _getHumanLikeDelay() {
  const LONG_PAUSE_CHANCE = 0.2; // 20% chance of long pause

  if (Math.random() < LONG_PAUSE_CHANCE) {
    // Long pause (Shortened for debugging/efficiency: 1 - 1.5 min)
    const MIN_LONG_PAUSE = 60000; // 1 min
    const MAX_LONG_PAUSE = 90000; // 1.5 min
    const delay = MIN_LONG_PAUSE + Math.random() * (MAX_LONG_PAUSE - MIN_LONG_PAUSE);
    console.log('[FlowController] Long pause selected (human-like break)');
    return delay;
  } else {
    // Normal pause (Shortened: 30s - 60s)
    const MIN_NORMAL_PAUSE = 30000; // 30 sec
    const MAX_NORMAL_PAUSE = 60000; // 60 sec
    return MIN_NORMAL_PAUSE + Math.random() * (MAX_NORMAL_PAUSE - MIN_NORMAL_PAUSE);
  }
}

/**
 * Get Flow automation state from storage
 * @returns {Promise<Object>}
 */
async function getFlowAutomationState() {
  const data = await storageGet(STORAGE_KEYS.FLOW_AUTOMATION);
  return data[STORAGE_KEYS.FLOW_AUTOMATION] || flowAutomationState;
}

/**
 * Update Flow automation state
 * @param {Object} updates - State updates
 */
async function updateFlowAutomationState(updates) {
  const current = await getFlowAutomationState();
  const updated = { ...current, ...updates };

  await storageSet({
    [STORAGE_KEYS.FLOW_AUTOMATION]: updated
  });

  flowAutomationState = updated;
}

/**
 * Get Video automation state from storage
 * @returns {Promise<Object>}
 */
async function getVideoAutomationState() {
  const data = await storageGet(STORAGE_KEYS.VIDEO_AUTOMATION);
  return data[STORAGE_KEYS.VIDEO_AUTOMATION] || videoAutomationState;
}

/**
 * Update Video automation state
 * @param {Object} updates - State updates
 */
async function updateVideoAutomationState(updates) {
  const current = await getVideoAutomationState();
  const updated = { ...current, ...updates };

  await storageSet({
    [STORAGE_KEYS.VIDEO_AUTOMATION]: updated
  });

  videoAutomationState = updated;
}

/**
 * Handle START_VIDEO_AUTOMATION message
 */
async function handleStartVideoAutomation(message, sendResponse) {
  console.log('[VideoController] Starting Video automation...');

  try {
    const products = message.products || [];

    console.log('[VideoController] ========== VIDEO AUTOMATION START ==========');
    
    // Filter products that have Image but NO Video
    const productsNeedingVideo = products.filter(p =>
      p.generatedImageUrl && // Must have image from Stage 1
      !p.videoUrl            // Must not have video yet
    );

    console.log(`[VideoController] Found ${productsNeedingVideo.length} products needing Video`);

    if (productsNeedingVideo.length === 0) {
      sendResponse({
        success: true,
        message: '✅ No products ready for video generation (check if images are generated)',
        total: 0,
        completed: 0
      });
      return;
    }

    // Clear alarms
    chrome.alarms.clearAll();

    // Init state
    videoAutomationState = {
      isRunning: true,
      queue: productsNeedingVideo.map(p => p.id),
      current: null,
      completed: [],
      errors: []
    };

    // Save to storage
    await storageSet({
      [STORAGE_KEYS.VIDEO_AUTOMATION]: videoAutomationState,
      [STORAGE_KEYS.STOP_VIDEO]: false
    });

    // Notify side panel
    notifySidePanel('VIDEO_AUTOMATION_STARTED', {
      total: productsNeedingVideo.length,
      queue: productsNeedingVideo.map(p => ({ id: p.id, name: p.name }))
    });

    sendResponse({
      success: true,
      message: `Starting Video automation for ${productsNeedingVideo.length} products`,
      total: productsNeedingVideo.length
    });

    // Start
    await processNextVideoProduct();

  } catch (error) {
    console.error('[VideoController] Error starting automation:', error);
    sendResponse({ success: false, error: error.message });
  }
}

/**
 * Process next video product
 */
async function processNextVideoProduct() {
  const state = await getVideoAutomationState();

  if (!state || !state.isRunning) {
    console.log('[VideoController] Automation not running');
    return;
  }

  if (state.queue.length === 0) {
    await completeVideoAutomation();
    return;
  }

  const productId = state.queue[0];
  const products = await storageGet(STORAGE_KEYS.PRODUCTS);
  const productList = products[STORAGE_KEYS.PRODUCTS] || [];
  const product = productList.find(p => p.id === productId);

  if (!product) {
    await skipVideoProduct(productId, 'Product not found');
    return;
  }

  // Update current
  await updateVideoAutomationState({ current: productId });

  notifySidePanel('VIDEO_PRODUCT_START', {
    productId: product.id,
    productName: product.name,
    current: state.completed.length + 1,
    total: state.completed.length + state.queue.length
  });

  // Open Video Tab
  await openVideoTab(product);
}

/**
 * Open Video Tab (AI Studio)
 */
async function openVideoTab(product) {
  try {
    const targetUrl = product.flowProjectUrl || 'https://labs.google/fx/tools/flow';
    const isNewProject = !product.flowProjectUrl;

    console.log(`[VideoController] Opening Google Flow (${isNewProject ? 'New' : 'Existing'} Project)...`);

    const tab = await chrome.tabs.create({
      url: targetUrl,
      active: true
    });

    const activeTab = tab;
    
    await waitForTabLoad(activeTab.id);
    console.log('[VideoController] Waiting for content script...');
    await ensureContentScriptReady(activeTab.id);

    console.log('[VideoController] Sending START_FLOW_PROJECT (Video Mode)...');
    await chrome.tabs.sendMessage(activeTab.id, {
      action: 'START_FLOW_PROJECT',
      product: product,
      mode: 'video',       // Explicit Video Mode
      reuseProject: !isNewProject // Only Video Flow checks reuse
    });

  } catch (error) {
    console.error('[VideoController] Error opening Video tab:', error);
    await skipVideoProduct(product.id, error.message);
  }
}

/**
 * Handle VIDEO_PROJECT_COMPLETED
 */
async function handleVideoProjectCompleted(data) {
  console.log('[VideoController] Video completed:', data);
  const { productId, videoUrl } = data;

  // 🔧 Defensive validation: Ensure videoUrl exists
  if (!videoUrl) {
    console.error('[VideoController] ❌ CRITICAL: videoUrl is undefined or null!', {
      productId,
      receivedData: data
    });
    // Continue anyway to update state, but log the issue
  } else {
    console.log('[VideoController] ✅ videoUrl received:', videoUrl.substring(0, 100));
  }

  try {
    // Update Product
    const products = await storageGet(STORAGE_KEYS.PRODUCTS);
    const productList = products[STORAGE_KEYS.PRODUCTS] || [];
    const product = productList.find(p => p.id === productId);

    if (product) {
      product.videoUrl = videoUrl;
      product.videoCreatedAt = Date.now();
      await storageSet({ [STORAGE_KEYS.PRODUCTS]: productList });
      
      // 🔧 Confirmation logging
      console.log('[VideoController] ✅ Product updated successfully:', {
        productId,
        productName: product.name?.substring(0, 30),
        hasVideoUrl: !!product.videoUrl,
        videoUrlPreview: product.videoUrl?.substring(0, 100)
      });
    } else {
      console.error('[VideoController] ❌ Product not found:', productId);
    }

    // Update State
    const state = await getVideoAutomationState();
    const completed = [...state.completed, productId];
    const queue = state.queue.slice(1);

    await updateVideoAutomationState({
      queue: queue,
      completed: completed,
      current: null
    });

    notifySidePanel('VIDEO_PRODUCT_COMPLETED', {
      productId,
      videoUrl,
      completed: completed.length,
      total: completed.length + queue.length
    });

    // Schedule Next
    if (queue.length > 0) {
      const delay = _getHumanLikeDelay(); // Reuse existing hook
      const delayMinutes = delay / (1000 * 60);

      // Create alarm for next product
      chrome.alarms.create(ALARM_NAME_NEXT_VIDEO_PRODUCT, { delayInMinutes: delayMinutes });
      console.log(`[VideoController] Scheduled next product in ${delayMinutes.toFixed(2)} minutes`);
      
      notifySidePanel('VIDEO_WAITING', {
        wakeUpAt: Date.now() + delay,
        delayMinutes,
        remaining: queue.length,
        total: completed.length + queue.length
      });
    } else {
      console.log('[VideoController] All video products completed!');
      await updateVideoAutomationState({ isRunning: false });
      notifySidePanel('VIDEO_AUTOMATION_COMPLETED', {
        completed: completed.length,
        total: completed.length
      });
    }

  } catch (error) {
    console.error('[VideoController] Error in handleVideoProjectCompleted:', error);
    // Don't stop the whole queue on one storage error, but do log it
  }
}


/**
 * Handle VIDEO_PROJECT_ERROR
 */
async function handleVideoProjectError(data) {
  const { productId, error } = data;
  await skipVideoProduct(productId, error);
}

/**
 * Skip Video Product
 */
async function skipVideoProduct(productId, reason) {
  console.log(`[VideoController] Skipping ${productId}: ${reason}`);
  const state = await getVideoAutomationState();
  const errors = [...state.errors, { productId, error: reason, timestamp: Date.now() }];
  const queue = state.queue.slice(1);

  await updateVideoAutomationState({
    queue: queue,
    errors: errors,
    current: null
  });

  notifySidePanel('VIDEO_PRODUCT_ERROR', { productId, error: reason });
  await closeVideoTabs();

  if (queue.length > 0) {
    const delay = _getHumanLikeDelay();
    const delayMinutes = delay / (1000 * 60);
    
    // Create alarm for next product
    chrome.alarms.create(ALARM_NAME_NEXT_VIDEO_PRODUCT, { delayInMinutes: delayMinutes });
    
    notifySidePanel('VIDEO_WAITING', {
      wakeUpAt: Date.now() + delay,
      delayMinutes,
      remaining: queue.length,
      total: state.completed.length + queue.length + 1 // +1 for the one we just skipped
    });
  } else {
    await completeVideoAutomation();
  }
}

/**
 * Complete Video Automation
 */
async function completeVideoAutomation() {
  console.log('[VideoController] All done');
  const state = await getVideoAutomationState();
  await updateVideoAutomationState({ isRunning: false, queue: [], current: null });
  notifySidePanel('VIDEO_AUTOMATION_COMPLETED', {
    completed: state.completed.length,
    errors: state.errors.length
  });
}

/**
 * Handle STOP_VIDEO_AUTOMATION
 */
async function handleStopVideoAutomation(sendResponse) {
  await storageSet({ [STORAGE_KEYS.STOP_VIDEO]: true });
  await updateVideoAutomationState({ isRunning: false });
  await closeVideoTabs();
  chrome.alarms.clear(ALARM_NAME_NEXT_VIDEO_PRODUCT);
  notifySidePanel('VIDEO_AUTOMATION_STOPPED', {});
  sendResponse({ success: true });
}

/**
 * Close Video Tabs (AI Studio)
 */
async function closeVideoTabs() {
  try {
    const tabs = await chrome.tabs.query({ url: '*://labs.google/*' });
    if (tabs.length > 0) await chrome.tabs.remove(tabs.map(t => t.id));
  } catch (e) {
    console.error(e);
  }
}

/**
 * Wait for tab to complete loading
 * @param {number} tabId - Tab ID
 * @param {number} timeout - Timeout in ms
 */
async function waitForTabLoad(tabId, timeout = 30000) {
  const startTime = Date.now();

  return new Promise((resolve, reject) => {
    const listener = (updatedTabId, changeInfo) => {
      if (updatedTabId === tabId && changeInfo.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };

    chrome.tabs.onUpdated.addListener(listener);

    // Timeout fallback
    setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      resolve(); // Resolve anyway, script injection might still work
    }, timeout);
  });
}

/**
 * Close all Flow tabs
 */
async function closeFlowTabs() {
  try {
    const tabs = await chrome.tabs.query({ url: '*://labs.google/*' });
    const tabIds = tabs.map(t => t.id);

    if (tabIds.length > 0) {
      await chrome.tabs.remove(tabIds);
      console.log(`[FlowController] Closed ${tabIds.length} Flow tab(s)`);
    }
  } catch (error) {
    console.error('[FlowController] Error closing tabs:', error);
  }
}

/**
 * Notify side panel of Flow automation updates
 * @param {string} event - Event name
 * @param {Object} data - Event data
 */
function notifySidePanel(event, data) {
  console.log(`[FlowController] Notifying side panel: ${event}`, data);

  try {
    // Side panel will listen for storage changes
    storageSet({
      _flowEvent: {
        event: event,
        data: data,
        timestamp: Date.now()
      }
    });
  } catch (e) {
    console.error('[FlowController] Failed to notify side panel:', e);
  }
}

// =====================================================
// MESSAGE LISTENER (with Feature C support)
// =====================================================

// Listen for extension installation
chrome.runtime.onInstalled.addListener((details) => {
  console.log('[Background] Extension event:', details.reason);

  if (details.reason === 'install') {
    console.log('[Background] Extension installed - initializing storage');

    // Initialize storage with default structure
    storageSet({
      products: [],
      flowUrls: [],
      videos: [],
      posts: [],
      metadata: {
        installedAt: new Date().toISOString(),
        version: chrome.runtime.getManifest().version
      }
    }, () => {
      console.log('[Background] Default storage initialized');
    });
  } else if (details.reason === 'update') {
    console.log('[Background] Extension updated');
  }
});

// Open side panel when extension icon is clicked
chrome.action.onClicked.addListener((tab) => {
  console.log('[Background] Extension icon clicked, opening side panel');
  if (chrome.sidePanel && typeof chrome.sidePanel.open === 'function') {
    chrome.sidePanel.open({ tabId: tab.id }).catch((err) => {
      console.log('[Background] Side panel open error (can ignore):', err);
    });
  }
});

/**
 * Handle alarms for Flow automation
 * Ensures processing resumes after inter-product delays
 */
chrome.alarms.onAlarm.addListener(async (alarm) => {
  console.log('[Background] Alarm received:', alarm.name);

  if (alarm.name === 'flow_heartbeat') {
    // Keep-alive heartbeat
    return;
  }

  if (alarm.name === ALARM_NAME_NEXT_PRODUCT) {
    console.log('[Background] Waking up for next Flow product...');
    try {
      // Verify automation is still running
      const state = await getFlowAutomationState();
      if (!state.isRunning) {
        console.log('[Background] Automation not running, skipping alarm');
        return;
      }

      // Close old tabs before starting next
      await closeFlowTabs();

      // Start next product
      await processNextFlowProduct();
    } catch (error) {
      console.error('[Background] Error in onAlarm handler:', error);
    }
  }

  if (alarm.name === ALARM_NAME_NEXT_VIDEO_PRODUCT) {
    console.log('[Background] Waking up for next Video product...');
    try {
      const state = await getVideoAutomationState();
      if (!state.isRunning) return;
      await closeVideoTabs();
      await processNextVideoProduct();
    } catch (e) {
      console.error(e);
    }
  }
});


// Listen for messages from content scripts and side panel
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('[Background] Message received:', message.action || message.type);

  // Feature C: Flow Automation messages
  if (message.action === 'START_FLOW_AUTOMATION') {
    handleStartFlowAutomation(message, sendResponse);
    return true; // Async response
  }

  // Feature D: Video Automation messages
  if (message.action === 'START_VIDEO_AUTOMATION') {
    handleStartVideoAutomation(message, sendResponse);
    return true;
  }

  // 🔧 FIX: Unified Message Router for Video Completion
  // Routes to FlowController (if chained) or VideoController (legacy)
  if (message.action === 'VIDEO_PROJECT_COMPLETED') {
    sendResponse({ success: true }); // Ack immediately
    (async () => {
      try {
        const flowState = await getFlowAutomationState();
        // Check if Flow Automation is running and if the completed video belongs to the current flow product
        if (flowState && flowState.isRunning && flowState.current === message.productId) {
           console.log('[Background] 🔀 Routing VIDEO_PROJECT_COMPLETED to FlowController (Chained Flow)');
           await handleFlowProjectCompleted(message);
        } else {
           // Default to Legacy Video Automation
           console.log('[Background] 🔀 Routing VIDEO_PROJECT_COMPLETED to VideoController (Legacy)');
           await handleVideoProjectCompleted(message);
        }
      } catch (err) {
         console.error('[Background] Error routing VIDEO_PROJECT_COMPLETED:', err);
      }
    })();
    return true;
  }

  if (message.action === 'VIDEO_PROJECT_ERROR') {
    sendResponse({ success: true });
    handleVideoProjectError(message);
    return true;
  }

  // Phase 4.1: Handle Image Partial Completion (Chained Flow)
  if (message.action === 'FLOW_IMAGE_PARTIAL_COMPLETED') {
    sendResponse({ success: true });
    handleFlowImagePartialCompleted(message).catch(err => {
      console.error('[Background] Error in partial completion handler:', err);
    });
    return true;
  }

  if (message.action === 'STOP_VIDEO_AUTOMATION') {
    handleStopVideoAutomation(sendResponse);
    return true;
  }

  if (message.action === 'FLOW_PROJECT_CREATED' || message.action === 'FLOW_PROJECT_COMPLETED') {
    // FIRE-AND-FORGET: Consolidate both to handleFlowProjectCompleted
    sendResponse({ success: true });
    handleFlowProjectCompleted(message).catch(err => {
      console.error('[Background] Error in completion handler:', err);
    });
    return true;
  }



  if (message.action === 'FLOW_PROJECT_ERROR') {
    // Fire-and-forget: Long-running operation, don't block message channel
    sendResponse({ success: true });
    handleFlowProjectError(message).catch(err => {
      console.error('[Background] Error in handleFlowProjectError:', err);
    });
    return true;
  }

  if (message.action === 'STOP_FLOW_AUTOMATION') {
    handleStopFlowAutomation(sendResponse);
    return true;
  }

  // Handle PING (Keep-Alive) from content script
  if (message.action === 'PING') {
    // console.log('[Background] PING received');
    sendResponse({ pong: true });
    return true; 
  }

  // Legacy messages (use message.type)
  const type = message.type;
  switch (type) {
    case 'CONTENT_SCRIPT_READY':
      console.log('[Background] Content script ready');
      sendResponse({ success: true });
      break;

    case 'MODAL_DETECTED':
      console.log('[Background] Modal detected:', message.data);
      sendResponse({ success: true });
      break;

    case 'PULL_PRODUCTS':
      console.log('[Background] Pull products requested');
      sendResponse({ success: true, error: 'Use content script instead' });
      break;

    default:
      console.log('[Background] Unknown message type:', type);
      sendResponse({ success: false, error: 'Unknown message type' });
  }

  return true;
});

// Note: chrome.sidePanel.onPanelOpened does NOT exist in Chrome API
// Use chrome.runtime.onInstalled or handle panel open in sidepanel.js instead

console.log('[Background] Service worker initialized');
