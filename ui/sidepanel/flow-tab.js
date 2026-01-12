/**
 * UI: Side Panel - Flow Tab Component
 *
 * Flow automation tab UI and functionality
 * Functional style - Factory function
 *
 * @author Claude (Oracle Framework)
 * @date 2025-12-28
 */

/**
 * Create flow tab component
 * @param {Object} dependencies - Injected dependencies
 * @returns {Object} Flow tab API
 */
function createFlowTab(dependencies = {}) {
  const {
    logger = (typeof createLogger !== 'undefined')
      ? createLogger('FlowTab')
      : console,
    storage = (typeof createStorage !== 'undefined')
      ? createStorage('FlowTab', { logger })
      : null
  } = dependencies;

  // Private state
  let products = [];
  let isProcessing = false;
  let countdownInterval = null;

  // ============================================================================
  // PRIVATE FUNCTIONS
  // ============================================================================

  function _toggleProgressSection(show) {
    const section = document.getElementById('flow-progress-section');
    if (section) {
      section.style.display = show ? 'block' : 'none';
      logger.debug('[_toggleProgressSection] Visibility updated:', show);
    } else {
      logger.warn('[_toggleProgressSection] Section element not found');
    }
  }

  function _updateProgress(completed, total) {
    const progressBar = document.getElementById('flow-progress-bar');
    const progressCount = document.getElementById('flow-progress-count');

    if (total > 0) {
      const percentage = Math.round((completed / total) * 100);
      
      if (progressBar) {
        progressBar.style.width = `${percentage}%`;
      }
      
      if (progressCount) {
        progressCount.textContent = `${completed}/${total}`;
      }
    }
  }

  async function _loadProducts() {
    logger.debug('[_loadProducts] Loading products from storage...');

    if (!storage) {
      logger.error('[_loadProducts] Storage not available!');
      return;
    }

    try {
      logger.debug('[_loadProducts] Calling storage.getProducts()...');
      products = await storage.getProducts();

      // 🔍 DEBUG: เพิ่ม logging ชัดๆ
      console.log('[FlowTab] ========== PRODUCTS LOADED ==========');
      console.log('[FlowTab] Total products:', products.length);
      console.log('[FlowTab] With imagePrompt:', products.filter(p => p.imagePrompt).length);
      console.log('[FlowTab] With characterImageUrl:', products.filter(p => p.characterImageUrl).length);
      console.log('[FlowTab] With flowProjectUrl:', products.filter(p => p.flowProjectUrl).length);
      console.log('[FlowTab] Ready for flow:', products.filter(p =>
        p.imagePrompt && p.characterImageUrl && !p.flowProjectUrl
      ).length);
      console.log('[FlowTab] Product details:', products.map(p => ({
        id: p.id,
        name: p.name?.substring(0, 30),
        hasPrompt: !!p.imagePrompt,
        hasCharacter: !!p.characterImageUrl,
        hasFlowUrl: !!p.flowProjectUrl
      })));
      console.log('[FlowTab] ========================================');

      logger.debug('[_loadProducts] Products loaded:', {
        count: products?.length || 0,
        products: products?.map(p => ({
          id: p.id,
          name: p.name,
          hasPrompt: !!p.imagePrompt,
          hasCharacter: !!p.characterImageUrl,
          hasFlowUrl: !!p.flowProjectUrl
        })) || []
      });

      _render();
      logger.debug('[_loadProducts] Render complete');

    } catch (error) {
      logger.error('[_loadProducts] Failed to load products', {
        error: error.message,
        stack: error.stack
      });
      products = [];
      _render(); // Still render to show empty state
    }
  }

  function _render() {
    logger.debug('[_render] Rendering flow product list...');

    const listEl = document.getElementById('flow-product-list');

    if (!listEl) {
      logger.error('[_render] Flow product list element NOT FOUND!');
      return;
    }

    logger.debug('[_render] List element found, filtering products...');

    // Filter products with prompts
    const productsWithPrompts = products.filter(p => p.imagePrompt);

    logger.debug('[_render] Products with prompts:', {
      total: products.length,
      withPrompts: productsWithPrompts.length
    });

    // Clear existing
    listEl.innerHTML = '';

    if (productsWithPrompts.length === 0) {
      logger.warn('[_render] No products with prompts, showing placeholder');
      listEl.innerHTML = '<div class="placeholder"><p>No products with prompts yet. Go to Tab 1 to generate prompts.</p></div>';
      _updateButtonState(); // Still update button state
      return;
    }

    // Render each product
    productsWithPrompts.forEach(product => {
      const card = _createProductCard(product);
      listEl.appendChild(card);
    });

    logger.debug('[_render] Product cards created');

    // Update counter
    _updateCounter();

    // ✅ KEY: Update button state after render
    _updateButtonState();

    logger.info('[_render] Flow products rendered', { count: productsWithPrompts.length });
  }

  function _createProductCard(product) {
    const card = document.createElement('div');
    card.className = 'flow-product-item';
    card.dataset.productId = product.id;

    const hasCharacter = !!product.characterImageUrl;
    const isCompleted = !!product.flowProjectUrl;

    if (isCompleted) {
      card.classList.add('completed');
    }

    card.innerHTML = `
      <img src="${product.imageUrl}"
           alt="${product.name}"
           class="flow-product-thumb"
           onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2248%22 height=%2248%22 viewBox=%220 0 48 48%22><rect fill=%22%23f3f4f6%22 width=%2248%22 height=%2248%22 rx=%228%22/><text x=%2224%22 y=%2226%22 text-anchor=%22middle%22 fill=%22%239ca3af%22 font-size=%2220%22>📦</text></svg>'">
      <div class="flow-product-info">
        <div class="flow-product-name">${product.name}</div>
        <div class="flow-product-status">
          ${hasCharacter
            ? '<span class="status-dot completed"></span> Character'
            : '<span class="status-dot pending"></span> No Character'
          }
          ${isCompleted
            ? ' • <span class="status-dot completed"></span> Flow Created'
            : ' • <span class="status-dot pending"></span> Pending'
          }
        </div>
      </div>
      ${isCompleted ? `
        <div class="flow-product-actions">
          <a href="${product.flowProjectUrl}" target="_blank" class="flow-product-link">Open →</a>
        </div>
      ` : ''}
    `;

    return card;
  }

  function _updateCounter() {
    const productsCountEl = document.getElementById('flow-products-count');
    const completedCountEl = document.getElementById('flow-completed-count');

    const readyCount = products.filter(p =>
      p.imagePrompt && p.characterImageUrl && !p.flowProjectUrl
    ).length;
    const completedCount = products.filter(p => p.flowProjectUrl).length;

    // 🔍 DEBUG: Log counter update
    console.log('[FlowTab] ========== COUNTER UPDATE ==========');
    console.log('[FlowTab] Ready products count:', readyCount);
    console.log('[FlowTab] Completed products count:', completedCount);
    console.log('[FlowTab] Ready products:', products.filter(p =>
      p.imagePrompt && p.characterImageUrl && !p.flowProjectUrl
    ).map(p => ({ id: p.id, name: p.name })));
    console.log('[FlowTab] ======================================');

    if (productsCountEl) {
      productsCountEl.textContent = readyCount;
    }

    if (completedCountEl) {
      completedCountEl.textContent = completedCount;
    }
  }

  /**
   * Start countdown timer
   * @param {number} wakeUpAt - Timestamp to wake up at
   */
  function _startCountdown(wakeUpAt) {
    // Clear existing
    if (countdownInterval) clearInterval(countdownInterval);

    const updateTimer = () => {
      const now = Date.now();
      const diff = wakeUpAt - now;

      if (diff <= 0) {
        if (countdownInterval) clearInterval(countdownInterval);
        _showStatus('loading', 'Starting next product...');
        return;
      }

      // Format MM:SS
      const minutes = Math.floor(diff / 60000);
      const seconds = Math.floor((diff % 60000) / 1000);
      const timeStr = `${minutes}:${seconds.toString().padStart(2, '0')}`;

      _showStatus('waiting', `Waiting... Next in ${timeStr}`);
    };

    // Initial update
    updateTimer();

    // Start interval
    countdownInterval = setInterval(updateTimer, 1000);
  }

  function _stopCountdown() {
    if (countdownInterval) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
  }

  async function _startAutomation() {
    logger.info('[_startAutomation] ========== START FLOW AUTOMATION ==========');

    if (isProcessing) {
      logger.warn('[_startAutomation] Already running, ignoring click');
      return;
    }

    // 🔍 DEBUG: Check products array
    logger.debug('[_startAutomation] Total products in memory:', {
      count: products.length,
      products: products.map(p => ({
        id: p.id,
        name: p.name,
        hasPrompt: !!p.imagePrompt,
        hasCharacter: !!p.characterImageUrl,
        hasFlowUrl: !!p.flowProjectUrl
      }))
    });

    // Get products ready for flow
    const readyProducts = products.filter(p =>
      p.imagePrompt && p.characterImageUrl && !p.flowProjectUrl
    );

    logger.debug('[_startAutomation] Filtered ready products:', {
      count: readyProducts.length,
      products: readyProducts.map(p => ({
        id: p.id,
        name: p.name
      }))
    });

    if (readyProducts.length === 0) {
      logger.warn('[_startAutomation] No products ready for flow automation!');
      logger.warn('[_startAutomation] Required: imagePrompt + characterImageUrl + no flowProjectUrl');
      _showStatus('warning', 'No products ready. Need imagePrompt + character.');
      return;
    }

    logger.info('[_startAutomation] Starting flow automation', {
      count: readyProducts.length,
      productIds: readyProducts.map(p => p.id)
    });

    try {
      isProcessing = true;
      _updateButtonState();
      _toggleProgressSection(true);
      _showStatus('loading', 'Starting flow automation...');

      // 🔍 DEBUG: Check chrome.runtime availability
      if (typeof chrome === 'undefined') {
        throw new Error('chrome API is not available');
      }

      if (!chrome.runtime) {
        throw new Error('chrome.runtime is not available');
      }

      logger.debug('[_startAutomation] chrome.runtime available, sending message...');

      // Send message to background to start automation
      const message = {
        action: 'START_FLOW_AUTOMATION',
        products: readyProducts
      };

      logger.debug('[_startAutomation] Sending message to background:', {
        action: message.action,
        productCount: message.products.length
      });

      chrome.runtime.sendMessage(message, (response) => {
        // 🔍 DEBUG: Check for chrome.runtime.lastError
        if (chrome.runtime.lastError) {
          logger.error('[_startAutomation] Chrome runtime error:', {
            error: chrome.runtime.lastError.message,
            stack: chrome.runtime.lastError.stack
          });
          _showStatus('error', `Chrome Error: ${chrome.runtime.lastError.message}`);
          isProcessing = false;
          _updateButtonState();
          return;
        }

        // 🔍 DEBUG: Check response
        logger.debug('[_startAutomation] Received response from background:', {
          hasResponse: !!response,
          success: response?.success,
          error: response?.error,
          message: response?.message
        });

        if (response?.success) {
          logger.info('[_startAutomation] ✓ Flow automation started successfully');
          _showStatus('success', 'Flow automation started');
        } else {
          logger.error('[_startAutomation] ✗ Failed to start automation', {
            error: response?.error,
            message: response?.message,
            fullResponse: response
          });
          _showStatus('error', `Failed: ${response?.error || 'Unknown error'}`);
          isProcessing = false;
          _updateButtonState();
        }
      });

      logger.debug('[_startAutomation] Message sent, waiting for response...');

    } catch (error) {
      logger.error('[_startAutomation] Exception during automation start:', {
        error: error.message,
        stack: error.stack
      });
      _showStatus('error', `Error: ${error.message}`);
      isProcessing = false;
      _updateButtonState();
    }
  }

  function _stopAutomation() {
    logger.info('Stopping flow automation');

    _stopCountdown();
    _toggleProgressSection(false);

    if (typeof chrome !== 'undefined' && chrome.runtime) {
      chrome.runtime.sendMessage({
        action: 'STOP_FLOW_AUTOMATION'
      });
    }

    isProcessing = false;
    _updateButtonState();
    _showStatus('idle', 'Automation stopped');
  }

  function _updateButtonState() {
    const startBtn = document.getElementById('btn-create-flow');
    const stopBtn = document.getElementById('btn-stop-flow');

    // 🔍 DEBUG: Log button state update
    logger.debug('[_updateButtonState] Updating button state...', {
      isProcessing,
      startBtnExists: !!startBtn,
      stopBtnExists: !!stopBtn,
      productsCount: products.length
    });

    // ✅ FIX: Check if we have ready products (not just isProcessing)
    const readyProducts = products.filter(p =>
      p.imagePrompt && p.characterImageUrl && !p.flowProjectUrl
    );

    const hasReadyProducts = readyProducts.length > 0;
    const shouldEnableStartBtn = !isProcessing && hasReadyProducts;

    logger.debug('[_updateButtonState] Button state calculation', {
      readyProductsCount: readyProducts.length,
      hasReadyProducts,
      shouldEnableStartBtn,
      startBtnWillBe: shouldEnableStartBtn ? 'ENABLED' : 'DISABLED'
    });

    // List ready products for debugging
    if (hasReadyProducts) {
      logger.debug('[_updateButtonState] Ready products:', readyProducts.map(p => ({
        id: p.id,
        name: p.name,
        hasPrompt: !!p.imagePrompt,
        hasCharacter: !!p.characterImageUrl,
        hasFlow: !!p.flowProjectUrl
      })));
    } else {
      logger.warn('[_updateButtonState] No ready products found!', {
        allProducts: products.map(p => ({
          id: p.id,
          name: p.name,
          hasPrompt: !!p.imagePrompt,
          hasCharacter: !!p.characterImageUrl,
          hasFlow: !!p.flowProjectUrl
        }))
      });
    }

    if (startBtn) {
      startBtn.disabled = !shouldEnableStartBtn;
      logger.debug('[_updateButtonState] Start button updated', {
        disabled: startBtn.disabled,
        wasPreviouslyDisabled: startBtn.disabled
      });
    } else {
      logger.error('[_updateButtonState] Start button NOT FOUND in DOM!');
    }

    if (stopBtn) {
      stopBtn.disabled = !isProcessing;
    } else {
      logger.warn('[_updateButtonState] Stop button not found');
    }
  }

  function _showStatus(type, message) {
    // Use progress-status element instead
    const statusEl = document.getElementById('flow-progress-status');
    if (statusEl) {
      statusEl.textContent = message;
    }
    logger.info(`[${type}] ${message}`);
  }

  // ============================================================================
  // EVENT LISTENERS
  // ============================================================================

  function _setupEventListeners() {
    logger.debug('[_setupEventListeners] Setting up event listeners...');

    // Start button
    const startBtn = document.getElementById('btn-create-flow');
    if (startBtn) {
      logger.debug('[_setupEventListeners] Start button found, attaching click listener');
      startBtn.addEventListener('click', () => {
        logger.debug('[_setupEventListeners] Start button clicked!');
        _startAutomation();
      });
    } else {
      logger.error('[_setupEventListeners] Start button NOT FOUND! Check if DOM is ready.');
    }

    // Stop button
    const stopBtn = document.getElementById('btn-stop-flow');
    if (stopBtn) {
      logger.debug('[_setupEventListeners] Stop button found, attaching click listener');
      stopBtn.addEventListener('click', () => {
        logger.debug('[_setupEventListeners] Stop button clicked!');
        _stopAutomation();
      });
    } else {
      logger.warn('[_setupEventListeners] Stop button not found');
    }

    // Listen for flow updates from background
    if (typeof chrome !== 'undefined' && chrome.storage) {
      logger.debug('[_setupEventListeners] Chrome storage available, setting up storage listener');
      chrome.storage.onChanged.addListener((changes, areaName) => {
        logger.debug('[_setupEventListeners] Storage changed:', {
          areaName,
          changedKeys: Object.keys(changes),
          hasProducts: !!changes.products,
          hasFlowEvent: !!changes._flowEvent
        });

        if (areaName === 'local') {
          // Reload products when storage changes
          if (changes.products) {
            logger.debug('[_setupEventListeners] Reloading products due to storage change');
            _loadProducts();
          }

          if (changes._flowEvent) {
            _handleFlowEvent(changes._flowEvent.newValue);
          }
        }
      });
    } else {
      logger.warn('[_setupEventListeners] Chrome storage not available');
    }

    logger.info('[_setupEventListeners] Event listeners setup complete');
  }

  /**
   * Handle flow events from storage
   */
  function _handleFlowEvent(flowEvent) {
    if (!flowEvent || !flowEvent.event) return;

    logger.debug('[_handleFlowEvent] Processing event:', flowEvent);

    if (flowEvent.event === 'FLOW_WAITING' && flowEvent.data?.wakeUpAt) {
      // Start countdown
      logger.info('[_handleFlowEvent] Starting countdown until:', new Date(flowEvent.data.wakeUpAt).toLocaleTimeString());
      _startCountdown(flowEvent.data.wakeUpAt);
      
      // Update progress
      if (flowEvent.data) {
        const completed = flowEvent.data.total - flowEvent.data.remaining;
        _updateProgress(completed, flowEvent.data.total || (completed + flowEvent.data.remaining));
      }
      
    } else if (flowEvent.event === 'FLOW_PRODUCT_START') {
      _stopCountdown();
      _showStatus('loading', `Processing: ${flowEvent.data.productName}`);
      
      if (flowEvent.data) {
        _updateProgress(flowEvent.data.current - 1, flowEvent.data.total);
      }
    } else if (flowEvent.event === 'FLOW_PRODUCT_COMPLETED') {
      _stopCountdown(); // Should already be stopped but safe to ensure
      
      if (flowEvent.data) {
        _updateProgress(flowEvent.data.completed, flowEvent.data.total);
      }
    } else if (flowEvent.event === 'FLOW_AUTOMATION_COMPLETED') {
      _stopCountdown();
      _showStatus('success', 'Automation Completed!');
      setTimeout(() => _toggleProgressSection(false), 5000);
      isProcessing = false;
      _updateButtonState();
    } else if (flowEvent.event === 'FLOW_PRODUCT_ERROR') {
      _stopCountdown();
      _showStatus('error', `Error: ${flowEvent.data.error}`);
    } else if (flowEvent.event === 'FLOW_AUTOMATION_STARTED') {
      _toggleProgressSection(true);
      _updateProgress(0, flowEvent.data.total);
      _showStatus('loading', 'Starting...');
      isProcessing = true;
      _updateButtonState();
    }
  }

  // ============================================================================
  // PUBLIC API
  // ============================================================================

  return {
    /**
     * Initialize flow tab
     */
    async init() {
      logger.info('='.repeat(60));
      logger.info('[init] ========== FLOW TAB INITIALIZATION ==========');
      logger.info('='.repeat(60));

      logger.debug('[init] Dependencies check:', {
        hasLogger: !!logger,
        hasStorage: !!storage,
        hasChrome: typeof chrome !== 'undefined'
      });

      _setupEventListeners();

      logger.debug('[init] Event listeners setup, loading products...');

      await _loadProducts();

      // Auto-resume check
      if (storage) {
        const flowState = await storage.get(dependencies.STORAGE_KEYS?.FLOW_AUTOMATION || 'flowAutomation');
        if (flowState && flowState.isRunning) {
          logger.info('[init] Automation is running, showing progress section');
          isProcessing = true;
          _toggleProgressSection(true);
          _updateButtonState();
          
          if (flowState.completed && flowState.queue) {
             _updateProgress(flowState.completed.length, flowState.completed.length + flowState.queue.length);
          }
        }
      }

      logger.debug('[init] Products loaded');

      logger.info('[init] ✓ Flow tab initialized successfully');
      logger.info('='.repeat(60));
    },

    /**
     * Refresh product list
     */
    async refresh() {
      await _loadProducts();
    },

    /**
     * Show flow tab
     */
    show() {
      const tabContent = document.getElementById('tab-flow');
      if (tabContent) {
        tabContent.style.display = 'block';
      }
    },

    /**
     * Hide flow tab
     */
    hide() {
      const tabContent = document.getElementById('tab-flow');
      if (tabContent) {
        tabContent.style.display = 'none';
      }
    },

    /**
     * Get products ready for flow
     * @returns {Array} Ready products
     */
    getReadyProducts() {
      return products.filter(p =>
        p.imagePrompt && p.characterImageUrl && !p.flowProjectUrl
      );
    },

    /**
     * Get completion status
     * @returns {Object} Status
     */
    getStatus() {
      const readyCount = products.filter(p =>
        p.imagePrompt && p.characterImageUrl && !p.flowProjectUrl
      ).length;
      const completedCount = products.filter(p => p.flowProjectUrl).length;

      return {
        total: products.length,
        ready: readyCount,
        completed: completedCount,
        isProcessing
      };
    }
  };
}

// ============================================================================
// EXPORTS
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createFlowTab };
}

if (typeof window !== 'undefined') {
  window.createFlowTab = createFlowTab;
}
