/**
 * UI: Side Panel - Main Entry Point
 *
 * Initializes all side panel components
 * Functional style - No classes
 *
 * @author Claude (Oracle Framework)
 * @date 2025-12-28
 */

// ============================================================================
// DEPENDENCIES (loaded via script tags in HTML)
// ============================================================================

// Core utilities should be loaded first:
// - core/logjs → createLogger
// - core/storage.js → createStorage, storageGet/Set
// - core/dom.js → createDOMUtils, sleep
// - core/constants.js → STORAGE_KEYS, MESSAGE_TYPES, etc.

// Components:
// - ui/sidepanel/product-list.js → createProductList
// - ui/sidepanel/character-upload.js → createCharacterUpload
// - ui/sidepanel/flow-tab.js → createFlowTab
// - ui/sidepanel/settings.js → createSettingsManager

// ============================================================================
// STATE
// ============================================================================

let currentTab = 'products';
let components = {};

// ============================================================================
// UTILITIES
// ============================================================================

/**
 * Sleep utility function
 * @param {number} ms - Milliseconds to sleep
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// ============================================================================
// CREATE STORAGE
// ============================================================================

const storage = (typeof createStorage !== 'undefined')
  ? createStorage('SidePanel')
  : null;

// ============================================================================
// TAB SWITCHING
// ============================================================================

function initTabSwitching() {
  const tabs = document.querySelectorAll('.tab-button');

  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const tabName = tab.dataset.tab;
      if (!tabName) return;

      log('Tab switched', 'SidePanel', 'info', { tab: tabName });
      switchTab(tabName);
    });
  });

  log('Tab switching initialized', 'SidePanel', 'info');
}

function switchTab(tabName) {
  // Hide all tab panes (FIXED: was .tab-content, should be .tab-pane)
  document.querySelectorAll('.tab-pane').forEach(pane => {
    pane.style.display = 'none';
    pane.classList.remove('active');
  });

  // Deactivate all tab buttons
  document.querySelectorAll('.tab-button').forEach(btn => {
    btn.classList.remove('active');
  });

  // Show selected tab
  const targetTab = document.getElementById(`tab-${tabName}`);
  if (targetTab) {
    targetTab.style.display = 'block';
    targetTab.classList.add('active');
  }

  // Activate tab button
  const targetBtn = document.querySelector(`.tab-button[data-tab="${tabName}"]`);
  if (targetBtn) {
    targetBtn.classList.add('active');
  }

  currentTab = tabName;

  // Notify components
  if (tabName === 'flow' && components.flowTab) {
    components.flowTab.refresh();
  }

  // Dispatch event
  window.dispatchEvent(new CustomEvent('tab:change', {
    detail: { tab: tabName }
  }));
}

// ============================================================================
// PHASE 3: HEADER STATS (PIPELINE COCKPIT)
// ============================================================================

/**
 * Update global header stats badges
 * @param {Object} stats - Stats object { products, images, videos }
 */
function updateHeaderStats(stats = { products: 0, images: 0, videos: 0 }) {
  const elProducts = document.getElementById('badge-count-products');
  const elImages = document.getElementById('badge-count-images');
  const elVideos = document.getElementById('badge-count-videos');

  if (elProducts) elProducts.textContent = stats.products;
  if (elImages) elImages.textContent = stats.images;
  if (elVideos) elVideos.textContent = stats.videos;

  // Add subtle animation class (blink)
  const badgeContainer = document.getElementById('pipeline-stats');
  if (badgeContainer) {
    badgeContainer.classList.add('pulse');
    setTimeout(() => badgeContainer.classList.remove('pulse'), 500);
  }
  
  log('Header stats updated', 'SidePanel', 'info', stats);
}

// ============================================================================
// STATUS DISPLAY
// ============================================================================

function updateStatus(type, message) {
  // FIXED: Use pull-status element in Pull Products tab
  const statusEl = document.getElementById('pull-status');
  if (!statusEl) {
    log('Pull status element not found', 'SidePanel', 'warn');
    return;
  }

  // Update status content
  const statusText = statusEl.querySelector('.status-text') || statusEl;
  statusText.textContent = message;

  // Update status class
  statusEl.className = `status-content status-${type}`;

  // Auto-hide success messages after 5 seconds
  if (type === 'success') {
    setTimeout(() => {
      statusText.textContent = 'Ready to pull';
      statusEl.className = 'status-content';
    }, 5000);
  }

  log('Status updated', 'SidePanel', 'debug', { type, message });
}

// ============================================================================
// PULL PRODUCTS (Feature A)
// ============================================================================

function initPullProducts() {
  const btnPull = document.getElementById('btn-pull');
  if (!btnPull) {
    log('Pull button not found', 'SidePanel', 'warn');
    return;
  }

  btnPull.addEventListener('click', async () => {
    log('Pull products clicked', 'SidePanel', 'info');

    try {
      btnPull.disabled = true;
      btnPull.innerHTML = '<span class="btn-icon">🔄</span><span class="btn-label">Pulling...</span>';
      updateStatus('loading', 'Opening TikTok Studio...');

      // Find existing TikTok Studio tab or create new one
      const tabs = await chrome.tabs.query({ url: 'https://www.tiktok.com/tiktokstudio/*' });
      let tab;

      if (tabs.length > 0) {
        tab = tabs[0];
        log('Using existing TikTok Studio tab', 'SidePanel', 'info', { tabId: tab.id });
      } else {
        tab = await chrome.tabs.create({
          url: 'https://www.tiktok.com/tiktokstudio',
          active: false
        });
        log('Created new TikTok Studio tab', 'SidePanel', 'info', { tabId: tab.id });
      }

      // Wait for tab to load and content script to be ready
      await sleep(3000);

      updateStatus('loading', 'Checking if content script is ready...');

      // Check if content script is ready
      const checkResponse = await chrome.tabs.sendMessage(tab.id, {
        type: 'CHECK_MODAL_STATE'
      }).catch(() => null);

      if (!checkResponse || !checkResponse.success) {
        updateStatus('error', 'Content script not ready. Please refresh TikTok Studio and try again.');
        btnPull.disabled = false;
        btnPull.innerHTML = '<span class="btn-icon">📦</span><span class="btn-label">Pull Products</span>';
        return;
      }

      // Check if modal is open
      const modalState = checkResponse.data;
      if (!modalState.isModalOpen) {
        updateStatus('error', 'Please open the Product Modal first (Add → Products)');
        btnPull.disabled = false;
        btnPull.innerHTML = '<span class="btn-icon">📦</span><span class="btn-label">Pull Products</span>';
        return;
      }

      updateStatus('loading', 'Pulling products from My shop tab...');

      // Send pull request to content script
      const pullResponse = await chrome.tabs.sendMessage(tab.id, {
        type: 'PULL_PRODUCTS'
      });

      if (pullResponse && pullResponse.success) {
        const products = pullResponse.products || [];

        log('Products pulled successfully', 'SidePanel', 'info', { count: products.length });

        // Update product list component
        if (components.productList) {
          components.productList.render(products);
        }

        // Show product list container
        const container = document.getElementById('product-list-container');
        if (container) {
          container.style.display = 'block';
        }

        // Update status
        const statusEl = document.getElementById('pull-status');
        if (statusEl) {
          statusEl.innerHTML = `<span class="status-text success">✓ Pulled ${products.length} products</span>`;
        }

        const statProducts = document.getElementById('stat-products');
        if (statProducts) {
          statProducts.textContent = products.length;
        }

        const resultBox = document.getElementById('pull-result');
        if (resultBox) {
          resultBox.style.display = 'block';
        }

        updateStatus('success', `✓ Pulled ${products.length} products`);
      } else {
        throw new Error(pullResponse?.error || 'Failed to pull products');
      }

    } catch (error) {
      log('Failed to pull products', 'SidePanel', 'error', { error: error.message });
      updateStatus('error', `Failed: ${error.message}`);
    } finally {
      btnPull.disabled = false;
      btnPull.innerHTML = '<span class="btn-icon">🔄</span><span class="btn-label">Pull Products</span>';
    }
  });

  log('Pull products initialized', 'SidePanel', 'info');
}

// ============================================================================
// CONTENT GENERATOR MANAGEMENT
// ============================================================================

/**
 * Re-initialize contentGenerator after API key changes
 * Called from settings.js after saving new API key
 * @returns {boolean} True if re-initialization successful
 */
function reinitializeContentGenerator() {
  log('Re-initializing content generator...', 'SidePanel', 'info');

  // Check if settings component exists
  if (!components.settings) {
    log('Settings component not initialized', 'SidePanel', 'error');
    return false;
  }

  // Get API key and model from settings
  const apiKey = components.settings.getApiKey();
  const model = components.settings.getModel();

  // Check if API key exists
  if (!apiKey || apiKey.trim().length === 0) {
    log('API key is empty, cannot re-initialize content generator', 'SidePanel', 'warn');
    components.openaiClient = null;
    components.contentGenerator = null;
    return false;
  }

  // Re-create OpenAI client
  if (typeof createOpenAIClient !== 'undefined') {
    components.openaiClient = createOpenAIClient({
      apiKey,
      model,
      logger: (typeof createLogger !== 'undefined') ? createLogger('OpenAI') : console
    });
    log('✓ OpenAI client re-created', 'SidePanel', 'info');
  }

  // Re-create content generator
  if (typeof createContentGenerator !== 'undefined' && components.openaiClient) {
    components.contentGenerator = createContentGenerator({
      openaiClient: components.openaiClient,
      settingsManager: components.settings
    });
    log('✓ Content generator re-created', 'SidePanel', 'info');
    log('Content generator is now ready for AI generation', 'SidePanel', 'info');
    return true;
  }

  log('Failed to re-create content generator', 'SidePanel', 'error');
  return false;
}

// ============================================================================
// IMPORT LOGIC (Phase 1 - With Feature B Auto-Generation)
// ============================================================================

/**
 * Phase 3: Validate API key before allowing import
 * @returns {Object} Validation result with isValid flag and message
 */
function _validateApiKeyForImport() {
  log('Validating API key for import', 'SidePanel', 'debug');

  // Check if settings component exists
  if (!components.settings) {
    log('Settings component not initialized', 'SidePanel', 'error');
    return {
      isValid: false,
      hasApiKey: false,
      message: 'Settings not initialized. Please reload the extension.'
    };
  }

  // Get API key from settings
  const apiKey = components.settings.getApiKey();

  // Check if API key exists and is not empty
  if (!apiKey || apiKey.trim().length === 0) {
    log('API key validation failed: No API key found', 'SidePanel', 'warn');
    return {
      isValid: false,
      hasApiKey: false,
      message: 'OpenAI API key is required to import products with AI content. Please add your API key in Settings tab.'
    };
  }

  // Validate API key format (basic check)
  if (apiKey.length < 20) {
    log('API key validation failed: Key too short', 'SidePanel', 'warn', {
      keyLength: apiKey.length
    });
    return {
      isValid: false,
      hasApiKey: true,
      message: 'API key seems invalid (too short). Please check your API key in Settings tab.'
    };
  }

  log('API key validation passed', 'SidePanel', 'info', {
    keyLength: apiKey.length,
    keyPreview: apiKey.substring(0, 3) + '...' + apiKey.slice(-4)
  });

  return {
    isValid: true,
    hasApiKey: true,
    message: null
  };
}

/**
 * Check if any products need AI generation
 * Products with existing AI content don't need new generation
 * @param {Array} products - Products to check
 * @returns {boolean} True if any product needs AI generation
 */
function _needsAIGeneration(products) {
  return products.some(product => {
    const hasCompleteAI = product.h1 && product.h2 &&
                          product.caption && product.speech &&
                          product.cta && product.imagePrompt;
    return !hasCompleteAI;
  });
}

function initImport() {
  const btnImport = document.getElementById('btn-import');
  if (!btnImport) return;

  btnImport.addEventListener('click', async () => {
    if (!components.productList) {
      log('Product list component not initialized', 'SidePanel', 'warn');
      return;
    }

    const selectedIds = components.productList.getSelectedIds();

    if (selectedIds.length === 0) {
      updateStatus('error', 'Please select at least 1 product');
      return;
    }

    log('Import button clicked', 'SidePanel', 'info', { count: selectedIds.length });

    try {
      btnImport.disabled = true;
      updateStatus('loading', `Importing ${selectedIds.length} products...`);

      // Get selected products from in-memory (latest pull)
      const pulledProducts = components.productList.getProducts();
      const selectedPulledProducts = pulledProducts.filter(p => selectedIds.includes(p.id));

      // ========================================
      // PHASE 3: VALIDATE API KEY BEFORE IMPORT
      // ========================================
      const needsAI = _needsAIGeneration(selectedPulledProducts);

      if (needsAI) {
        const apiKeyValidation = _validateApiKeyForImport();

        if (!apiKeyValidation.isValid) {
          updateStatus('error', apiKeyValidation.message);
          btnImport.disabled = false;

          log('Import blocked: API key validation failed', 'SidePanel', 'warn', {
            reason: apiKeyValidation.message
          });

          // Hint: Switch to settings tab
          setTimeout(() => {
            if (confirm(apiKeyValidation.message + '\n\nGo to Settings tab to add your API key?')) {
              switchTab('settings');
            }
          }, 500);

          return;
        }
      } else {
        log('All products have existing AI content, skipping API key check', 'SidePanel', 'info');
      }

      // ========================================
      // FIX: Merge with existing products from storage to preserve AI-generated content
      // ========================================
      let existingProducts = [];
      if (storage) {
        existingProducts = await storage.getProducts() || [];
        log('Loaded existing products from storage', 'SidePanel', 'info', { count: existingProducts.length });
      }

      // Create Map of existing products for O(1) lookup
      const existingProductMap = new Map(
        existingProducts.map(p => [p.id, p])
      );

      // Merge pulled products with existing products
      const productsToImport = selectedPulledProducts.map(pulled => {
        const existing = existingProductMap.get(pulled.id);

        if (existing) {
          // Product exists: merge existing AI fields with new pull data
          log('Merging existing product', 'SidePanel', 'info', {
            productId: pulled.id,
            hasAI: !!existing.h1
          });

          return {
            ...pulled,  // Fresh pull data (name, price, stock, etc.)
            // Preserve AI-generated content if exists
            h1: existing.h1 || null,
            h2: existing.h2 || null,
            caption: existing.caption || null,
            speech: existing.speech || null,
            cta: existing.cta || null,
            imagePrompt: existing.imagePrompt || null,
            videoPrompt: existing.videoPrompt || null,
            // Preserve generation metadata
            generatedAt: existing.generatedAt || null,
            isAIGenerated: existing.isAIGenerated || false
          };
        }

        // New product: use pulled data as-is
        log('New product to import', 'SidePanel', 'info', { productId: pulled.id });
        return pulled;
      });

      // Get character
      const character = components.characterUpload?.getCharacter();

      // ========================================
      // PHASE 1: AUTO-GENERATE AI CONTENT (1 Tab Flow)
      // ========================================
      if (components.contentGenerator && components.promptBuilder) {
        updateStatus('loading', `Processing ${productsToImport.length} products...`);

        const productsWithContent = [];
        const importedIds = new Set(selectedIds); // Track imported IDs
        let skippedCount = 0;
        let generatedCount = 0;

        for (let i = 0; i < productsToImport.length; i++) {
          const product = productsToImport[i];

          // FIX: Check if product already has AI content
          const hasExistingAI = product.h1 && product.h2 && product.caption &&
                                product.speech && product.cta;

          if (hasExistingAI) {
            // Product already has AI content, preserve it
            log('Product has existing AI content, skipping generation', 'SidePanel', 'info', {
              productId: product.id,
              generatedAt: product.generatedAt
            });

            const enrichedProduct = {
              ...product,
              characterImageUrl: character?.dataUrl || product.characterImageUrl || null,
              characterFilename: character?.filename || product.characterFilename || null,
              // Preserve existing AI content
              h1: product.h1,
              h2: product.h2,
              caption: product.caption,
              speech: product.speech,
              cta: product.cta,
              imagePrompt: product.imagePrompt || null,
              videoPrompt: product.videoPrompt || null,
              // Preserve metadata
              generatedAt: product.generatedAt,
              isImported: true,
              isAIGenerated: true
            };

            productsWithContent.push(enrichedProduct);
            await _updateProductInList(enrichedProduct);
            skippedCount++;
            continue;
          }

          // Generate new AI content
          const progress = `Generating ${i + 1}/${productsToImport.length}: ${product.name}`;
          updateStatus('loading', progress);

          try {
            // Generate content using AI
            const content = await components.contentGenerator.generateForProduct(product);
            const prompts = components.promptBuilder.buildAllPrompts(content, product, true);

            // Merge everything
            const enrichedProduct = {
              ...product,
              characterImageUrl: character?.dataUrl || null,
              characterFilename: character?.filename || null,
              // AI-generated content
              h1: content.h1,
              h2: content.h2,
              caption: content.caption,
              speech: content.speech,
              cta: content.cta,
              // Prompts for Phase 2
              imagePrompt: prompts.imagePrompt,
              videoPrompt: prompts.videoPrompt,
              // State tracking
              generatedAt: new Date().toISOString(),
              isImported: true,
              isAIGenerated: true
            };

            productsWithContent.push(enrichedProduct);

            // ✅ KEY: Update product in list immediately
            await _updateProductInList(enrichedProduct);

            log('Content generated for product', 'SidePanel', 'info', {
              productId: product.id,
              h1: content.h1
            });
            generatedCount++;

          } catch (error) {
            log('Failed to generate content for product', 'SidePanel', 'error', {
              productId: product.id,
              error: error.message
            });

            // Still import but without AI content
            const fallbackProduct = {
              ...product,
              characterImageUrl: character?.dataUrl || null,
              isImported: true,
              isAIGenerated: false,
              generationError: error.message
            };
            productsWithContent.push(fallbackProduct);
            await _updateProductInList(fallbackProduct);
          }
        }

        log('AI generation summary', 'SidePanel', 'info', {
          total: productsToImport.length,
          skipped: skippedCount,
          generated: generatedCount
        });

        // Save to storage
        if (storage) {
          await storage.importProducts(productsWithContent);

          if (character) {
            await storage.set({ globalCharacter: character });
            log('Global character cached', 'SidePanel', 'info', {
              filename: character.filename
            });
          }
        }

        updateStatus('success', `✓ Imported ${productsWithContent.length} products (${generatedCount} new AI, ${skippedCount} existing)`);

        // ✅ KEY: Clear ONLY character, keep products
        components.characterUpload?.clear();

        // ✅ KEY: Update button state
        _updateImportButtonState();

        // ✅ Phase 2 Option B: Show Review UI for per-product character override
        showReviewUI(productsWithContent);

        log('Import complete, showing review UI', 'SidePanel', 'info');

      } else {
        // Fallback: No AI generation
        updateStatus('warning', 'OpenAI not configured, importing without AI content...');

        const productsWithoutAI = productsToImport.map(product => ({
          ...product,
          characterImageUrl: character?.dataUrl || null,
          isImported: true,
          isAIGenerated: false
        }));

        if (storage) {
          await storage.importProducts(productsWithoutAI);
          if (character) {
            await storage.set({ globalCharacter: character });
          }
        }

        // Update products in list
        for (const product of productsWithoutAI) {
          await _updateProductInList(product);
        }

        components.characterUpload?.clear();
        _updateImportButtonState();

        // ✅ Phase 2 Option B: Show Review UI even for non-AI imports
        showReviewUI(productsWithoutAI);

        updateStatus('success', `✓ Imported ${productsWithoutAI.length} products (no AI content)`);
        log('Import complete, showing review UI', 'SidePanel', 'info');
      }

    } catch (error) {
      log('Import failed', 'SidePanel', 'error', { error: error.message });
      updateStatus('error', `Import failed: ${error.message}`);
    } finally {
      btnImport.disabled = false;
    }
  });

  log('Import initialized with Feature B integration', 'SidePanel', 'info');
}

function formatProductDetails(product) {
  return `ชื่อ: ${product.name}
Code: ${product.code}
ราคา: ฿${product.price}
สต็อก: ${product.stock}`;
}

// ============================================================================
// HELPER FUNCTIONS (1 Tab Flow)
// ============================================================================

/**
 * Update product card in list after import
 * @param {Object} product - Product with AI-generated content
 */
async function _updateProductInList(product) {
  const card = document.querySelector(`.product-card[data-product-id="${product.id}"]`);
  if (!card) {
    log('Product card not found for update', 'SidePanel', 'warn', { productId: product.id });
    return;
  }

  // Add AI generated class
  if (product.isAIGenerated) {
    card.classList.add('ai-generated');
    card.setAttribute('data-ai-generated', 'true');

    // Add badge if not exists
    if (!card.querySelector('.badge-ai')) {
      const meta = card.querySelector('.product-card-meta');
      if (meta) {
        const badge = document.createElement('span');
        badge.className = 'badge badge-ai';
        badge.textContent = '✨ AI Generated';
        meta.appendChild(badge);
      }
    }
  }

  // Add imported class
  card.classList.add('imported');

  // Update and disable checkbox
  const checkbox = card.querySelector('input[type="checkbox"]');
  if (checkbox) {
    checkbox.checked = false;
    checkbox.disabled = true;
  }

  // Remove from selected in component
  if (components.productList) {
    const selectedIds = components.productList.getSelectedIds();
    if (Array.isArray(selectedIds)) {
      const index = selectedIds.indexOf(product.id);
      if (index > -1) {
        selectedIds.splice(index, 1);
      }
    }
  }

  // Remove selected styling
  card.classList.remove('selected');

  log('Product card updated', 'SidePanel', 'debug', {
    productId: product.id,
    isAIGenerated: product.isAIGenerated
  });
}

/**
 * Update import button state based on remaining selections
 */
function _updateImportButtonState() {
  const btnImport = document.getElementById('btn-import');
  if (!btnImport) return;

  // Get remaining selectable products
  if (components.productList) {
    const selectedIds = components.productList.getSelectedIds();
    const allProducts = components.productList.getProducts();

    // Count non-imported products
    const availableProducts = allProducts.filter(p => !p.isImported);

    if (selectedIds.length === 0) {
      btnImport.disabled = true;
      if (availableProducts.length > 0) {
        btnImport.innerHTML = '<span class="btn-icon">📥</span><span class="btn-label">Select Products to Import</span>';
      } else {
        btnImport.innerHTML = '<span class="btn-icon">✓</span><span class="btn-label">All Products Imported</span>';
      }
    } else {
      btnImport.disabled = false;
      btnImport.innerHTML = `<span class="btn-icon">📥</span><span class="btn-label">Import ${selectedIds.length} Products</span>`;
    }
  }

  log('Import button state updated', 'SidePanel', 'debug');
}

// ============================================================================
// REVIEW UI (Phase 4 - Per-Product Character Override)
// ============================================================================

/**
 * Show Review UI for per-product character override
 * Called after import is complete
 * @param {Array} products - Imported products with global character
 */
function showReviewUI(products) {
  log('Showing review UI', 'SidePanel', 'info', { count: products.length });

  // Get container
  const tabPull = document.getElementById('tab-pull');
  if (!tabPull) {
    log('Tab pull not found', 'SidePanel', 'error');
    return;
  }

  // Hide existing content temporarily
  const existingContent = tabPull.querySelectorAll(':scope > *:not(.review-ui-container)');
  existingContent.forEach(el => el.style.display = 'none');

  // Create or get review container
  let reviewContainer = tabPull.querySelector('.review-ui-container');
  if (!reviewContainer) {
    reviewContainer = document.createElement('div');
    reviewContainer.className = 'review-ui-container';
    tabPull.appendChild(reviewContainer);
  }

  // Build review UI
  reviewContainer.innerHTML = `
    <div class="review-header">
      <h2>✨ Review & Customize Characters</h2>
      <p class="review-status">${products.length} products imported with global character. Customize per-product below:</p>
    </div>

    <div class="review-product-list">
      ${products.map(product => _createReviewProductCard(product)).join('')}
    </div>

    <div class="review-actions">
      <button id="btn-review-confirm" class="btn btn-primary">
        <span class="btn-icon">✓</span>
        <span class="btn-label">Confirm & Go to Flow Tab</span>
      </button>
      <button id="btn-review-back" class="btn btn-secondary">
        <span class="btn-icon">←</span>
        <span class="btn-label">Back to Pull</span>
      </button>
    </div>
  `;

  // Attach event listeners
  _attachReviewEventListeners(products);

  updateStatus('success', `✓ ${products.length} products ready for review`);
}

/**
 * Create review product card HTML
 * @param {Object} product - Product with characterImageUrl
 * @returns {string} HTML string
 */
function _createReviewProductCard(product) {
  const hasCharacter = !!product.characterImageUrl;

  return `
    <div class="review-product-card" data-product-id="${product.id}">
      <div class="review-product-header">
        <img src="${product.imageUrl}" alt="${product.name}" class="review-product-image">
        <div class="review-product-info">
          <div class="review-product-name">${product.name}</div>
          <div class="review-product-meta">
            <span>💰 ${product.price}</span>
            ${hasCharacter ? '<span class="badge success">✓ Has Character</span>' : '<span class="badge warning">⚠ No Character</span>'}
          </div>
        </div>
      </div>

      <div class="review-character-section">
        <div class="review-character-label">Character</div>
        <div class="review-character-preview">
          ${hasCharacter
            ? `<img src="${product.characterImageUrl}" class="review-character-img" alt="Character">`
            : `<div class="review-character-empty">📎 No character</div>`
          }
        </div>
        <div class="review-character-actions">
          <button class="btn-small btn-review-change" data-product-id="${product.id}">
            ${hasCharacter ? 'Change' : 'Upload'}
          </button>
          ${hasCharacter ? `
            <button class="btn-small btn-danger btn-review-remove" data-product-id="${product.id}">
              Remove
            </button>
          ` : ''}
        </div>
        <input type="file" class="review-character-input" data-product-id="${product.id}"
               accept="image/png,image/jpeg,image/webp" style="display: none;">
      </div>
    </div>
  `;
}

/**
 * Attach event listeners for review UI
 * @param {Array} products - Products being reviewed
 */
function _attachReviewEventListeners(products) {
  // Change/Upload character buttons
  document.querySelectorAll('.btn-review-change').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const productId = e.target.dataset.productId;
      const fileInput = document.querySelector(`.review-character-input[data-product-id="${productId}"]`);
      if (fileInput) fileInput.click();
    });
  });

  // File input change
  document.querySelectorAll('.review-character-input').forEach(input => {
    input.addEventListener('change', async (e) => {
      const productId = e.target.dataset.productId;
      if (e.target.files.length > 0) {
        await _handleReviewCharacterUpload(productId, e.target.files[0], products);
      }
    });
  });

  // Remove character buttons
  document.querySelectorAll('.btn-review-remove').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const productId = e.target.dataset.productId;
      await _handleReviewCharacterRemove(productId, products);
    });
  });

  // Confirm button
  const confirmBtn = document.getElementById('btn-review-confirm');
  if (confirmBtn) {
    confirmBtn.addEventListener('click', async () => {
      await _confirmReview();
    });
  }

  // Back button
  const backBtn = document.getElementById('btn-review-back');
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      _closeReviewUI();
    });
  }
}

/**
 * Handle character upload in review UI
 */
async function _handleReviewCharacterUpload(productId, file, products) {
  log('Uploading character in review', 'SidePanel', 'info', { productId, filename: file.name });

  // Validate
  if (!file.type.startsWith('image/')) {
    updateStatus('error', 'Please select an image file');
    return;
  }

  const maxSize = 5 * 1024 * 1024;
  if (file.size > maxSize) {
    updateStatus('error', 'Image too large (max 5MB)');
    return;
  }

  try {
    // Read as base64
    const dataUrl = await _readFileAsBase64(file);

    // Update in storage
    if (storage) {
      await storage.updateProductCharacter(productId, dataUrl);
    }

    // Update in memory
    const product = products.find(p => p.id === productId);
    if (product) {
      product.characterImageUrl = dataUrl;
    }

    // Re-render review UI
    const productObj = products.find(p => p.id === productId);
    if (productObj) {
      showReviewUI(products);
    }

    updateStatus('success', `Character updated: ${file.name}`);

  } catch (error) {
    log('Failed to upload character', 'SidePanel', 'error', { error: error.message });
    updateStatus('error', 'Failed to upload character');
  }
}

/**
 * Handle character removal in review UI
 */
async function _handleReviewCharacterRemove(productId, products) {
  log('Removing character in review', 'SidePanel', 'info', { productId });

  try {
    // Update in storage (null = use global)
    if (storage) {
      await storage.updateProductCharacter(productId, null);
    }

    // Update in memory
    const product = products.find(p => p.id === productId);
    if (product) {
      product.characterImageUrl = null;
    }

    // Re-render review UI
    showReviewUI(products);

    updateStatus('success', 'Character removed (will use global)');

  } catch (error) {
    log('Failed to remove character', 'SidePanel', 'error', { error: error.message });
    updateStatus('error', 'Failed to remove character');
  }
}

/**
 * Read file as base64
 */
function _readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = () => reject(new Error('FileReader error'));
    reader.readAsDataURL(file);
  });
}

/**
 * Confirm review and go to Flow tab
 */
async function _confirmReview() {
  log('Confirming review', 'SidePanel', 'info');

  // Close review UI
  _closeReviewUI();

  // Switch to Flow tab
  switchTab('flow');

  // Refresh flow tab to show updated characters
  if (components.flowTab) {
    await components.flowTab.refresh();
  }

  updateStatus('success', '✓ Characters saved. Ready to create Flow projects!');
}

/**
 * Close review UI and restore original content
 */
function _closeReviewUI() {
  log('Closing review UI', 'SidePanel', 'info');

  const tabPull = document.getElementById('tab-pull');
  if (!tabPull) return;

  // Remove review container
  const reviewContainer = tabPull.querySelector('.review-ui-container');
  if (reviewContainer) {
    reviewContainer.remove();
  }

  // Show original content
  const existingContent = tabPull.querySelectorAll(':scope > *:not(.review-ui-container)');
  existingContent.forEach(el => el.style.display = '');

  log('Review UI closed', 'SidePanel', 'debug');
}

// ============================================================================
// MESSAGE LISTENER (from background/content scripts)
// ============================================================================

function initMessageListener() {
  if (typeof chrome === 'undefined' || !chrome.runtime) return;

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    log('Message received', 'SidePanel', 'debug', { action: message.action });

    switch (message.action) {
      case 'PRODUCTS_SCRAPED':
        // Show scraped products in product list
        if (components.productList) {
          components.productList.render(message.products);
        }
        updateStatus('success', `✓ Pulled ${message.products.length} products`);
        sendResponse({ success: true });
        break;

      case 'FLOW_PROJECT_CREATED':
        log('Flow project created', 'SidePanel', 'info', message.data);
        if (components.flowTab) {
          components.flowTab.refresh();
        }
        sendResponse({ success: true });
        break;

      case 'FLOW_AUTOMATION_COMPLETE':
        log('Flow automation complete', 'SidePanel', 'info', message.data);
        updateStatus('success', '✓ Flow automation complete');
        if (components.flowTab) {
          components.flowTab.refresh();
        }
        sendResponse({ success: true });
        break;

      default:
        break;
    }

    return true; // Indicates async response
  });

  log('Message listener initialized', 'SidePanel', 'info');
}

// ============================================================================
// STORAGE CHANGES LISTENER
// ============================================================================

function initStorageListener() {
  if (typeof chrome === 'undefined' || !chrome.storage) return;

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;

    log('Storage changed', 'SidePanel', 'debug', { keys: Object.keys(changes) });

    // Handle flow event updates
    if (changes._flowEvent) {
      const event = changes._flowEvent.newValue;
      log('Flow event', 'SidePanel', 'info', event);

      if (event.type === 'progress') {
        updateStatus('loading', event.message);
      } else if (event.type === 'complete') {
        updateStatus('success', event.message);
        if (components.flowTab) {
          components.flowTab.refresh();
        }
      } else if (event.type === 'error') {
        updateStatus('error', event.message);
      }
    }

    // Refresh flow tab when products change
    // Note: productList updates DOM directly via _updateProductInList(), no refresh needed
    if (changes.products && components.flowTab) {
      components.flowTab.refresh();
    }
  });

  log('Storage listener initialized', 'SidePanel', 'info');
}

// ============================================================================
// INITIALIZATION
// ============================================================================

async function initSidePanel() {
  log('='.repeat(50), 'SidePanel', 'info');
  log('Side Panel Initializing...', 'SidePanel', 'info');
  log('='.repeat(50), 'SidePanel', 'info');

  // Initialize components
  if (typeof createProductList !== 'undefined') {
    components.productList = createProductList({ storage });
    log('✓ Product list component created', 'SidePanel', 'info');
  }

  if (typeof createCharacterUpload !== 'undefined') {
    components.characterUpload = createCharacterUpload({ storage });
    components.characterUpload.init();
    log('✓ Character upload component created', 'SidePanel', 'info');
  }

  if (typeof createFlowTab !== 'undefined') {
    components.flowTab = createFlowTab({ storage });
    await components.flowTab.init();
    log('✓ Flow tab component created', 'SidePanel', 'info');
  }

  if (typeof createVideoTab !== 'undefined') {
    components.videoTab = createVideoTab({ storage });
    await components.videoTab.init();
    log('✓ Video tab component created', 'SidePanel', 'info');
  }

  if (typeof createSettingsManager !== 'undefined') {
    components.settings = createSettingsManager({ storage });
    await components.settings.init();
    log('✓ Settings component created', 'SidePanel', 'info');
  }

  // ========================================
  // FEATURE B: GEN COMPOSE (Phase 1)
  // ========================================
  console.log('[DEBUG-INIT] Creating OpenAI client...');
  console.log('[DEBUG-INIT] createOpenAIClient exists?', typeof createOpenAIClient !== 'undefined');
  console.log('[DEBUG-INIT] components.settings exists?', typeof components.settings !== 'undefined');

  if (typeof createOpenAIClient !== 'undefined' && components.settings) {
    // Get API key and model from settings
    const apiKey = components.settings.getApiKey();
    const model = components.settings.getModel();

    console.log('[DEBUG-INIT] apiKey (last 4):', apiKey ? '***' + apiKey.slice(-4) : 'NONE');
    console.log('[DEBUG-INIT] model:', model);
    console.log('[DEBUG-INIT] apiKey truthy?', !!apiKey);

    if (apiKey) {
      components.openaiClient = createOpenAIClient({
        apiKey,
        model,
        logger: (typeof createLogger !== 'undefined') ? createLogger('OpenAI') : console
      });
      console.log('[DEBUG-INIT] ✓ OpenAI client created');
      log('✓ OpenAI client created', 'SidePanel', 'info');
    } else {
      console.log('[DEBUG-INIT] ✗ API key is EMPTY, skipping OpenAI client creation');
      log('OpenAI API key not set, Feature B will be disabled', 'SidePanel', 'warn');
      components.openaiClient = null;
    }
  }

  console.log('[DEBUG-INIT] components.openaiClient after init:', typeof components.openaiClient);

  if (typeof createPromptBuilder !== 'undefined') {
    components.promptBuilder = createPromptBuilder();
    console.log('[DEBUG-INIT] ✓ Prompt builder created');
    log('✓ Prompt builder created', 'SidePanel', 'info');
  }

  console.log('[DEBUG-INIT] createContentGenerator exists?', typeof createContentGenerator !== 'undefined');
  console.log('[DEBUG-INIT] components.openaiClient exists?', typeof components.openaiClient !== 'undefined');

  if (typeof createContentGenerator !== 'undefined' && components.openaiClient) {
    components.contentGenerator = createContentGenerator({
      openaiClient: components.openaiClient,
      settingsManager: components.settings
    });
    console.log('[DEBUG-INIT] ✓ Content generator created');
    log('✓ Content generator created', 'SidePanel', 'info');
  } else {
    console.log('[DEBUG-INIT] ✗ Content generator NOT created');
    console.log('[DEBUG-INIT]   - createContentGenerator exists?', typeof createContentGenerator !== 'undefined');
    console.log('[DEBUG-INIT]   - openaiClient exists?', typeof components.openaiClient !== 'undefined');
    log('Content generator not created (missing OpenAI client)', 'SidePanel', 'warn');
  }

  // Initialize features
  initTabSwitching();
  initPullProducts();
  initImport();
  initMessageListener();
  initStorageListener();

  // Load initial data
  if (components.characterUpload) {
    await components.characterUpload.loadFromStorage();
  }

  // Phase 3.1: Dummy Stats Wiring (Test Render)
  updateHeaderStats({ products: 120, images: 45, videos: 12 });

  log('='.repeat(50), 'SidePanel', 'info');
  log('Side Panel Ready ✓', 'SidePanel', 'info');
  log('='.repeat(50), 'SidePanel', 'info');
}

// ============================================================================
// EXPORTS
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    initSidePanel,
    reinitializeContentGenerator
  };
}

// Also expose globally for settings.js to call
if (typeof window !== 'undefined') {
  window.reinitializeContentGenerator = reinitializeContentGenerator;
}

// ============================================================================
// AUTO-INITIALIZE
// ============================================================================

if (typeof window !== 'undefined') {
  // Wait for DOM to be ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSidePanel);
  } else {
    initSidePanel();
  }
}
