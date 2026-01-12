/**
 * UI: Side Panel - Video Tab Component
 *
 * Video generation automation tab UI and functionality
 * Functional style - Factory function
 *
 * @author Claude (Oracle Framework)
 * @date 2026-01-07
 */

/**
 * Create video tab component
 * @param {Object} dependencies - Injected dependencies
 * @returns {Object} Video tab API
 */
function createVideoTab(dependencies = {}) {
  const {
    logger = (typeof createLogger !== 'undefined')
      ? createLogger('VideoTab')
      : console,
    storage = (typeof createStorage !== 'undefined')
      ? createStorage('VideoTab', { logger })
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
    const section = document.getElementById('video-progress-section');
    if (section) {
      section.style.display = show ? 'block' : 'none';
    }
  }

  function _updateProgress(completed, total) {
    const progressBar = document.getElementById('video-progress-bar');
    const progressCount = document.getElementById('video-progress-count');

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
    if (!storage) return;

    try {
      products = await storage.getProducts();
      _render();
    } catch (error) {
      logger.error('Failed to load products', error);
      products = [];
      _render();
    }
  }

  function _render() {
    const listEl = document.getElementById('video-product-list');
    if (!listEl) return;

    // Filter products that have images (ready for video) or already have video
    const productsWithImages = products.filter(p => p.generatedImageUrl);

    listEl.innerHTML = '';

    if (productsWithImages.length === 0) {
      listEl.innerHTML = '<div class="placeholder"><p>No products with images. Run Flow Automation (Tab 2) first.</p></div>';
      _updateButtonState();
      return;
    }

    productsWithImages.forEach(product => {
      const card = _createProductCard(product);
      listEl.appendChild(card);
    });

    _updateCounter();
    _updateButtonState();
  }

  function _createProductCard(product) {
    const card = document.createElement('div');
    card.className = 'video-product-item flow-product-item'; // Reuse flow styles or add new ones
    card.dataset.productId = product.id;

    const isCompleted = !!product.videoUrl;

    if (isCompleted) {
      card.classList.add('completed');
    }

    card.innerHTML = `
      <img src="${product.generatedImageUrl || product.imageUrl}"
           alt="${product.name}"
           class="flow-product-thumb"
           onerror="this.src='data:image/svg+xml,<svg>...</svg>'">
      <div class="flow-product-info">
        <div class="flow-product-name">${product.name}</div>
        <div class="flow-product-status">
          ${isCompleted
            ? '<span class="status-dot completed"></span> Video Ready'
            : '<span class="status-dot pending"></span> Pending Video'
          }
        </div>
      </div>
      ${isCompleted ? `
        <div class="flow-product-actions">
          <a href="${product.videoUrl}" target="_blank" class="flow-product-link">Watch →</a>
        </div>
      ` : ''}
    `;

    return card;
  }

  function _updateCounter() {
    const productsCountEl = document.getElementById('video-products-count');
    const completedCountEl = document.getElementById('video-completed-count');

    const readyCount = products.filter(p => p.generatedImageUrl && !p.videoUrl).length;
    const completedCount = products.filter(p => p.videoUrl).length;

    if (productsCountEl) productsCountEl.textContent = readyCount;
    if (completedCountEl) completedCountEl.textContent = completedCount;
  }

  function _startCountdown(wakeUpAt) {
    if (countdownInterval) clearInterval(countdownInterval);

    const updateTimer = () => {
      const diff = wakeUpAt - Date.now();
      if (diff <= 0) {
        clearInterval(countdownInterval);
        _showStatus('loading', 'Starting next...');
        return;
      }
      const minutes = Math.floor(diff / 60000);
      const seconds = Math.floor((diff % 60000) / 1000);
      _showStatus('waiting', `Next in ${minutes}:${seconds.toString().padStart(2, '0')}`);
    };

    updateTimer();
    countdownInterval = setInterval(updateTimer, 1000);
  }

  function _stopCountdown() {
    if (countdownInterval) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
  }

  async function _startAutomation() {
    if (isProcessing) return;

    const readyProducts = products.filter(p => p.generatedImageUrl && !p.videoUrl);

    if (readyProducts.length === 0) {
      _showStatus('warning', 'No products ready for video.');
      return;
    }

    try {
      isProcessing = true;
      _updateButtonState();
      _toggleProgressSection(true);
      _showStatus('loading', 'Starting video automation...');

      chrome.runtime.sendMessage({
        action: 'START_VIDEO_AUTOMATION',
        products: readyProducts
      }, (response) => {
        if (response?.success) {
          _showStatus('success', 'Video automation started');
        } else {
          _showStatus('error', `Failed: ${response?.error}`);
          isProcessing = false;
          _updateButtonState();
        }
      });

    } catch (error) {
      _showStatus('error', error.message);
      isProcessing = false;
      _updateButtonState();
    }
  }

  function _stopAutomation() {
    _stopCountdown();
    _toggleProgressSection(false);
    chrome.runtime.sendMessage({ action: 'STOP_VIDEO_AUTOMATION' });
    isProcessing = false;
    _updateButtonState();
  }

  function _updateButtonState() {
    const startBtn = document.getElementById('btn-create-video');
    const stopBtn = document.getElementById('btn-stop-video');
    
    const readyProducts = products.filter(p => p.generatedImageUrl && !p.videoUrl);
    const hasReadyProducts = readyProducts.length > 0;

    if (startBtn) startBtn.disabled = !(!isProcessing && hasReadyProducts);
    if (stopBtn) stopBtn.disabled = !isProcessing;
  }

  function _showStatus(type, message) {
    const statusEl = document.getElementById('video-progress-status');
    if (statusEl) statusEl.textContent = message;
    logger.info(`[${type}] ${message}`);
  }

  function _setupEventListeners() {
    const startBtn = document.getElementById('btn-create-video');
    const stopBtn = document.getElementById('btn-stop-video');

    if (startBtn) startBtn.addEventListener('click', _startAutomation);
    if (stopBtn) stopBtn.addEventListener('click', _stopAutomation);

    if (typeof chrome !== 'undefined' && chrome.storage) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === 'local') {
          if (changes.products) _loadProducts();
          if (changes.videoAutomation) {
             const state = changes.videoAutomation.newValue;
             if (state) {
                isProcessing = state.isRunning;
                _updateButtonState();
                if (state.isRunning) _toggleProgressSection(true);
             }
          }
          // We might need a specific event key if we want detailed progress like Flow
          // For now, let's assume we reuse the flow event pattern or just poll storage
          // Actually, let's look at background.js... I used notifySidePanel('VIDEO_...') which writes to `_flowEvent` (renaming it? No, I reused `notifySidePanel` which writes `_flowEvent` key).
          // Ah, I need to check if I should write to `_videoEvent` or if `notifySidePanel` writes to `_flowEvent`.
          // In background.js (Step 167): `notifySidePanel` writes to `_flowEvent`.
          // So I should listen to `_flowEvent` even for Video events, OR I should have updated notifySidePanel to use a generic key.
          // Let's assume I need to listen to `_flowEvent` but check the event name.
          if (changes._flowEvent) {
             _handleVideoEvent(changes._flowEvent.newValue);
          }
        }
      });
    }
  }

  function _handleVideoEvent(eventData) {
    if (!eventData || !eventData.event.startsWith('VIDEO_')) return;

    if (eventData.event === 'VIDEO_WAITING') {
      _toggleProgressSection(true);
      _startCountdown(eventData.data.wakeUpAt);
      _updateProgress(
         eventData.data.remaining ? (eventData.data.total || 0) - eventData.data.remaining : 0, 
         eventData.data.total
      );
    } else if (eventData.event === 'VIDEO_PRODUCT_START') {
      _toggleProgressSection(true);
      _stopCountdown();
      _showStatus('loading', `Processing: ${eventData.data.productName}`);
      _updateProgress(eventData.data.current - 1, eventData.data.total);
    } else if (eventData.event === 'VIDEO_PRODUCT_COMPLETED') {
        _updateProgress(eventData.data.completed, eventData.data.total);
        
        // Granular update: Find card and update status
        const { productId, videoUrl } = eventData.data;
        const card = document.getElementById('video-product-list')?.querySelector(`[data-product-id="${productId}"]`);
        
        if (card) {
            card.classList.add('completed');
            const statusEl = card.querySelector('.flow-product-status');
            if (statusEl) {
                statusEl.innerHTML = '<span class="status-dot completed"></span> Video Ready';
            }
            
            // Add link if missing
            if (!card.querySelector('.flow-product-actions')) {
                const actionsDiv = document.createElement('div');
                actionsDiv.className = 'flow-product-actions';
                actionsDiv.innerHTML = `<a href="${videoUrl}" target="_blank" class="flow-product-link">Watch →</a>`;
                card.appendChild(actionsDiv);
            }
        }
    } else if (eventData.event === 'VIDEO_PRODUCT_ERROR') {
       _showStatus('error', `Error: ${eventData.data.error || 'Unknown error'}`);
       
       const { productId } = eventData.data;
       const card = document.getElementById('video-product-list')?.querySelector(`[data-product-id="${productId}"]`);
       if (card) {
           const statusEl = card.querySelector('.flow-product-status');
           if (statusEl) {
               statusEl.innerHTML = '<span class="status-dot error"></span> Error';
           }
       }
    } else if (eventData.event === 'VIDEO_WAITING') {
       const { wakeUpAt, delayMinutes, remaining } = eventData.data;
       _startCountdown(wakeUpAt, `Next video in ${delayMinutes.toFixed(1)}m... (${remaining} left)`);
    } else if (eventData.event === 'VIDEO_AUTOMATION_COMPLETED') {
      _stopCountdown();
      _showStatus('success', 'Video Batch Completed!');
      isProcessing = false;
      _updateButtonState();
    } else if (eventData.event === 'VIDEO_AUTOMATION_STARTED') {
      _toggleProgressSection(true);
      _updateProgress(0, eventData.data.total);
      isProcessing = true;
      _updateButtonState();
    }
  }

  return {
    async init() {
      _setupEventListeners();
      await _loadProducts();
      
      // Auto-resume check for Video
      if (storage) {
        const state = await storage.get(STORAGE_KEYS.VIDEO_AUTOMATION);
        const videoState = state[STORAGE_KEYS.VIDEO_AUTOMATION];
        
        if (videoState && videoState.isRunning) {
          isProcessing = true;
          _toggleProgressSection(true);
          _updateButtonState();
          
          if (videoState.completed && videoState.queue) {
            _updateProgress(
              videoState.completed.length, 
              videoState.completed.length + videoState.queue.length
            );
          }
        }
      }
    },
    show() {
      const tab = document.getElementById('tab-video');
      if (tab) tab.style.display = 'block';
    },
    hide() {
      const tab = document.getElementById('tab-video');
      if (tab) tab.style.display = 'none';
    }
  };
}

if (typeof window !== 'undefined') {
  window.createVideoTab = createVideoTab;
}
