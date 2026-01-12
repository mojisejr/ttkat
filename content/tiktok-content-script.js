// =====================================================
// TikTok Shop Automation - Content Script
// Functional style - Factory functions
//
// @author Claude (Oracle Framework)
// @date 2025-12-28
// =====================================================

// IMMEDIATE LOG - Script loaded
console.log('='.repeat(60));
console.log('[ContentScript] 🟢 SCRIPT LOADED - TikTok Shop Automation');
console.log('[ContentScript] URL:', window.location.href);
console.log('[ContentScript] Time:', new Date().toISOString());
console.log('='.repeat(60));

// =====================================================
// CONSTANTS
// =====================================================

const SELECTORS = {
  // Try multiple selectors for modal
  MODAL: '[role="dialog"][title*="Add product links"], [role="dialog"][title*="add product links"], .TUXModal, .TUXModal[class*="product"]',
  TABLE: '.product-table',
  ROW: '.product-tb-row, tr[class*="product-tb-row"]',
  TAB_MY_SHOP: '.TUXTabBar-item:nth-child(1)',
  TAB_SHOWCASE: '.TUXTabBar-item:nth-child(2)',
  NEXT_BUTTON: '.tiktok-pagination-item-right-arrow, .pagination-next, .tiktok-pagination-item-right-arrow svg',
  PAGINATION_ACTIVE: '.tiktok-pagination-item-is-active, .pagination-item-active, .tiktok-pagination-item-is-active',
  PRODUCT_NAME: '.product-name',
  PRODUCT_IMAGE: 'img.product-image',
  PRODUCT_STATUS: '.product-status'
};

const TAB_NAMES = {
  MY_SHOP: 'my-shop',
  SHOWCASE: 'showcase'
};

const DEFAULTS = {
  SCRAPING_DELAY: 1000,
  PAGE_LOAD_WAIT: 2000,
  MAX_RETRIES: 3
};

const MESSAGE_TYPES = {
  PULL_PRODUCTS: 'PULL_PRODUCTS',
  CHECK_MODAL_STATE: 'CHECK_MODAL_STATE',
  MODAL_DETECTED: 'MODAL_DETECTED',
  CONTENT_SCRIPT_READY: 'CONTENT_SCRIPT_READY'
};

// =====================================================
// LOGGER
// =====================================================

/**
 * Create logger instance
 * @param {string} context - Logger context
 * @returns {Object} Logger API
 */
function createLogger(context = 'App') {
  const levels = {
    DEBUG: 0,
    INFO: 1,
    WARN: 2,
    ERROR: 3
  };
  let currentLevel = levels.DEBUG; // Show ALL logs

  function _log(level, message, data) {
    if (levels[level] < currentLevel) return;

    const timestamp = new Date().toISOString();
    const prefix = `[${context}] [${level}]`;

    if (Object.keys(data).length > 0) {
      console.log(`${prefix} ${message}`, data);
    } else {
      console.log(`${prefix} ${message}`);
    }
  }

  return {
    debug(message, data = {}) {
      _log('DEBUG', message, data);
    },

    info(message, data = {}) {
      _log('INFO', message, data);
    },

    warn(message, data = {}) {
      _log('WARN', message, data);
    },

    error(message, data = {}) {
      _log('ERROR', message, data);
    },

    setLevel(level) {
      currentLevel = levels[level] || levels.INFO;
    }
  };
}

// =====================================================
// DOM UTILS
// =====================================================

/**
 * Create DOM utilities instance
 * @param {Object} dependencies - Injected dependencies
 * @returns {Object} DOM utils API
 */
function createDOMUtils(dependencies = {}) {
  const {
    logger = createLogger('DOMUtils')
  } = dependencies;

  function _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  return {
    async waitForElement(selector, timeout = 5000) {
      logger.debug('Waiting for element', { selector, timeout });
      const startTime = Date.now();

      while (Date.now() - startTime < timeout) {
        const element = document.querySelector(selector);
        if (element) {
          logger.debug('Element found', { selector });
          return element;
        }
        await _sleep(100);
      }

      logger.warn('Element not found', { selector, timeout });
      return null;
    },

    async clickElement(element, delay = 100) {
      await _sleep(delay);
      element.click();
      logger.debug('Element clicked', {
        tagName: element.tagName,
        className: element.className
      });
    },

    sleep(ms) {
      return _sleep(ms);
    },

    getCurrentTab() {
      const myShopTab = document.querySelector(SELECTORS.TAB_MY_SHOP);
      const isMyShopActive = myShopTab?.classList.contains('TUXTabBar-itemTitle--active') ||
                            myShopTab?.querySelector('.TUXTabBar-itemTitle--active');

      const showcaseTab = document.querySelector(SELECTORS.TAB_SHOWCASE);
      const isShowcaseActive = showcaseTab?.classList.contains('TUXTabBar-itemTitle--active') ||
                              showcaseTab?.querySelector('.TUXTabBar-itemTitle--active');

      if (isMyShopActive) return TAB_NAMES.MY_SHOP;
      if (isShowcaseActive) return TAB_NAMES.SHOWCASE;

      return null;
    },

    getCurrentPageNumber() {
      const activePage = document.querySelector(SELECTORS.PAGINATION_ACTIVE);
      if (activePage) {
        const pageNum = parseInt(activePage.textContent.trim());
        return !isNaN(pageNum) ? pageNum : 1;
      }
      return 1;
    },

    async waitForTableStable() {
      await _sleep(500);

      let prevRowCount = 0;
      let stableCount = 0;

      for (let i = 0; i < DEFAULTS.MAX_RETRIES; i++) {
        const rows = document.querySelectorAll(SELECTORS.ROW);
        const rowCount = rows.length;

        if (rowCount === prevRowCount && rowCount > 0) {
          stableCount++;
          if (stableCount >= 2) {
            logger.debug('Table is stable', { rowCount });
            return;
          }
        } else if (rowCount > 0) {
          prevRowCount = rowCount;
          stableCount = 0;
        }

        await _sleep(200);
      }

      logger.debug('Table stability timeout');
    }
  };
}

// =====================================================
// TIKTOK CONTENT SCRIPT
// =====================================================

/**
 * Create TikTok content script instance
 * @param {Object} dependencies - Injected dependencies
 * @returns {Object} Content script API
 */
function createTikTokContentScript(dependencies = {}) {
  const {
    logger = createLogger('ContentScript'),
    dom = createDOMUtils({ logger })
  } = dependencies;

  // Private state
  let modalObserver = null;
  let isModalOpen = false;

  // Private functions
  function _generateId() {
    return `prod_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  function _checkModal() {
    // Try to find modal with any selector
    const modalSelectors = SELECTORS.MODAL.split(', ');
    let modal = null;

    for (const selector of modalSelectors) {
      modal = document.querySelector(selector);
      if (modal) {
        logger.debug('Modal found with selector', { selector });
        break;
      }
    }

    const isOpen = !!modal;

    if (isOpen && !isModalOpen) {
      logger.info('🎉 Product modal OPENED');
      isModalOpen = true;
      _onModalOpen(modal);
    } else if (!isOpen && isModalOpen) {
      logger.info('🔒 Product modal CLOSED');
      isModalOpen = false;
    }
  }

  async function _onModalOpen(modal) {
    await dom.sleep(500);

    const currentTab = dom.getCurrentTab();
    const currentPage = dom.getCurrentPageNumber();

    logger.info('Modal state', {
      tab: currentTab,
      page: currentPage
    });

    chrome.runtime.sendMessage({
      type: MESSAGE_TYPES.MODAL_DETECTED,
      data: {
        tab: currentTab,
        page: currentPage,
        isMyShopPage1: currentTab === TAB_NAMES.MY_SHOP && currentPage === 1
      }
    });
  }

  async function _scrapeTab(tabName) {
    console.log('[ContentScript] 📋 Scraping tab:', tabName);

    const currentTab = dom.getCurrentTab();
    if (currentTab !== tabName) {
      console.log('[ContentScript] 🔄 Switching to tab:', tabName);
      const targetTab = tabName === TAB_NAMES.MY_SHOP
        ? document.querySelector(SELECTORS.TAB_MY_SHOP)
        : document.querySelector(SELECTORS.TAB_SHOWCASE);

      if (targetTab) {
        await dom.clickElement(targetTab);
        await dom.sleep(DEFAULTS.PAGE_LOAD_WAIT);
        console.log('[ContentScript] ✅ Tab switched');
      }
    }

    const products = [];
    const seenProductIds = new Set(); // Track product IDs to detect duplicates
    let page = 1;
    const visitedPages = new Set([1]); // Track visited pages
    let hasMore = true;

    // First, scan all pagination to show summary
    const totalPages = await _scanTotalPages();

    console.log('[ContentScript] 📊 PAGES SUMMARY:');
    console.log('[ContentScript] ├─ Tab:', tabName);
    console.log('[ContentScript] ├─ Total pages detected:', totalPages || 'Unknown (will auto-detect)');
    console.log('[ContentScript] └─ Starting scrape...');

    while (hasMore) {
      const currentPageNum = dom.getCurrentPageNumber();
      console.log('[ContentScript] 📄 Scraping page', currentPageNum, 'of tab:', tabName);
      logger.info(`Scraping page ${currentPageNum}`, { tab: tabName });

      // Check if we've been to this page before (loop detection)
      if (visitedPages.has(currentPageNum) && currentPageNum !== 1) {
        console.log('[ContentScript] ⚠️ Page', currentPageNum, 'already visited! Stopping.');
        logger.warn('Detected page loop, stopping scrape', { page: currentPageNum });
        break;
      }

      await dom.waitForTableStable();

      const rows = document.querySelectorAll(SELECTORS.ROW);
      console.log('[ContentScript] Found', rows.length, 'rows on page', currentPageNum);
      logger.debug(`Found ${rows.length} rows on page ${currentPageNum}`);

      let pageProductCount = 0;
      for (const row of rows) {
        const product = _parseProductRow(row);
        if (product) {
          // Check for duplicate product IDs
          if (seenProductIds.has(product.code)) {
            console.log('[ContentScript] ⚠️ Duplicate product ID:', product.code, '- skipping');
            continue;
          }
          seenProductIds.add(product.code);
          products.push(product);
          pageProductCount++;
          console.log('[ContentScript] ✅ Product:', product.name, '|', product.code);
        }
      }

      // If no new products on this page, we might be at the end
      if (pageProductCount === 0 && rows.length > 0) {
        console.log('[ContentScript] ⚠️ No new products parsed, possible end of pages');
      }

      visitedPages.add(currentPageNum);

      hasMore = await _goToNextPage();
      if (hasMore) {
        await dom.sleep(DEFAULTS.SCRAPING_DELAY);
      }
    }

    console.log('[ContentScript] ✅ Tab scraping complete:', tabName, '| Total:', products.length);
    console.log('[ContentScript] 📊 Pages visited:', Array.from(visitedPages).sort((a, b) => a - b).join(', '));
    logger.info(`Scraped ${products.length} products from ${tabName} across ${visitedPages.size} pages`);
    return products;
  }

  async function _goToNextPage() {
    const nextButton = document.querySelector(SELECTORS.NEXT_BUTTON);
    const currentPage = dom.getCurrentPageNumber();

    if (!nextButton || nextButton.disabled || nextButton.classList.contains('disabled')) {
      console.log('[ContentScript] 🔚 No more pages (button disabled)');
      logger.debug('No more pages (button disabled)');
      return false;
    }

    console.log('[ContentScript] ➡️ Going to next page from', currentPage, '...');
    await dom.clickElement(nextButton);
    await dom.sleep(DEFAULTS.PAGE_LOAD_WAIT);

    // Check if we've returned to page 1 (meaning we reached the end and wrapped around)
    const newPage = dom.getCurrentPageNumber();
    if (newPage === 1 && currentPage > 1) {
      console.log('[ContentScript] 🔚 Returned to page 1 - reached end of pagination');
      logger.info('Reached end of pagination (returned to page 1)');
      return false;
    }

    // If page didn't change, next button might not be working
    if (newPage === currentPage) {
      console.log('[ContentScript] 🔚 Page did not change after clicking next - reached end');
      logger.info('Page did not change - likely at last page');
      return false;
    }

    console.log('[ContentScript] ✅ Now on page', newPage);
    return true;
  }

  async function _scanTotalPages() {
    try {
      // Try to find all page numbers in pagination
      const pageItems = document.querySelectorAll('.tiktok-pagination-item, .pagination-item');
      const pageNumbers = [];

      for (const item of pageItems) {
        const num = parseInt(item.textContent?.trim());
        if (!isNaN(num) && num > 0) {
          pageNumbers.push(num);
        }
      }

      if (pageNumbers.length > 0) {
        const maxPage = Math.max(...pageNumbers);
        console.log('[ContentScript] 📊 Detected', maxPage, 'total pages from pagination UI');
        return maxPage;
      }

      // Alternative: check if next button is disabled = only 1 page
      const nextButton = document.querySelector(SELECTORS.NEXT_BUTTON);
      if (!nextButton || nextButton.disabled) {
        console.log('[ContentScript] 📊 Only 1 page (next button disabled)');
        return 1;
      }

      console.log('[ContentScript] 📊 Could not determine total pages - will auto-detect');
      return null;
    } catch (error) {
      console.log('[ContentScript] ⚠️ Error scanning total pages:', error.message);
      return null;
    }
  }

  function _parseProductRow(row) {
    try {
      // Get all direct <td> children of the <tr>
      const tds = Array.from(row.children).filter(child => child.tagName === 'TD');

      console.log('[ContentScript] 🔍 Parsing row...', {
        tdsCount: tds.length,
        rowClass: row.className
      });

      if (tds.length < 5) {
        console.log('[ContentScript] ⚠️ Row has too few cells, skipping');
        logger.warn('Invalid row structure - too few cells', { cellCount: tds.length });
        return null;
      }

      // Cell 0: Product info (name + image)
      const nameCell = tds[0];
      const name = nameCell.querySelector('.product-name')?.textContent?.trim() || '';
      const image = nameCell.querySelector('.product-image, img')?.src || '';

      // Cell 1: Product ID
      const productId = tds[1].textContent?.trim() || '';

      // Cell 2: Price
      const priceText = tds[2].textContent?.trim() || '฿0';
      const price = parseFloat(priceText.replace(/[฿$,]/g, '')) || 0;

      // Cell 3: Stock
      const stock = parseInt(tds[3].textContent?.trim()) || 0;

      // Cell 5: Status (skip cell 4 which is empty)
      const statusCell = tds[5];
      const status = statusCell.querySelector('.product-status')?.textContent?.trim().toLowerCase() || 'active';

      if (!productId) {
        console.log('[ContentScript] ⚠️ Could not find product ID in row');
        logger.warn('Product missing ID', { name });
        return null;
      }

      console.log('[ContentScript] ✅ Parsed product:', {
        name: name.substring(0, 30) + '...',
        code: productId,
        price: price,
        stock: stock,
        status: status
      });

      return {
        id: _generateId(),
        name,
        highlights: '',
        code: productId,
        flowProjectUrl: '',
        imageUrl: image,
        price,
        stock,
        status
      };
    } catch (error) {
      console.error('[ContentScript] ❌ Failed to parse row:', error);
      logger.error('Failed to parse row', { error: error.message, stack: error.stack });
      return null;
    }
  }

  async function _ensureMyShopPage1() {
    console.log('[ContentScript] 📍 Ensuring My shop page 1...');
    const currentTab = dom.getCurrentTab();
    const currentPage = dom.getCurrentPageNumber();

    logger.info('Current state', { tab: currentTab, page: currentPage });

    if (currentTab !== TAB_NAMES.MY_SHOP) {
      console.log('[ContentScript] 🔄 Switching to My shop tab...');
      logger.info('Switching to My shop tab');
      const myShopTab = document.querySelector(SELECTORS.TAB_MY_SHOP);
      if (myShopTab) {
        await dom.clickElement(myShopTab);
        await dom.sleep(DEFAULTS.PAGE_LOAD_WAIT);
        console.log('[ContentScript] ✅ Switched to My shop');
      }
    }

    if (dom.getCurrentPageNumber() !== 1) {
      console.log('[ContentScript] 🔄 Going to page 1...');
      logger.info('Navigating to page 1');
      const firstPage = document.querySelector('.tiktok-pagination-item');
      if (firstPage) {
        await dom.clickElement(firstPage);
        await dom.sleep(DEFAULTS.PAGE_LOAD_WAIT);
        console.log('[ContentScript] ✅ Now on page 1');
      }
    }

    logger.info('Ensured My shop page 1');
  }

  async function _pullProducts() {
    console.log('[ContentScript] === 🚀 STARTING PRODUCT PULL (My shop only) ===');
    logger.info('Starting product pull (My shop only)');

    // Manually check for modal (in case observer missed it)
    _checkModal();

    logger.info('Modal status check', { isModalOpen });
    console.log('[ContentScript] Modal is open:', isModalOpen);

    if (!isModalOpen) {
      console.error('[ContentScript] ❌ MODAL IS NOT OPEN!');
      logger.error('Modal is not open!');
      throw new Error('Product modal ไม่เปิดอยู่ กรุณาเปิด Modal ก่อน (คลิกปุ่ม Add → Products)');
    }

    console.log('[ContentScript] ✅ Modal confirmed open, proceeding...');

    await _ensureMyShopPage1();

    console.log('[ContentScript] 📦 Pulling from My shop tab...');
    logger.info('Pulling from My shop tab...');
    const products = await _scrapeTab(TAB_NAMES.MY_SHOP);

    console.log('[ContentScript] ✅ My shop complete:', products.length, 'products');
    console.log('[ContentScript] === ✅ PULL COMPLETE ===');
    console.log('[ContentScript] Total products:', products.length);
    logger.info('Pull completed', { total: products.length });

    return {
      success: true,
      products: products,
      results: {
        total: products.length
      }
    };
  }

  // Public API
  return {
    /**
     * Initialize content script
     */
    init() {
      console.log('[ContentScript] 🚀 INIT called - Setting up everything...');

      logger.info('=== INIT START ===');
      logger.info('URL', { href: window.location.href });

      this.startModalObserver();
      console.log('[ContentScript] ✅ Modal observer started');

      chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        console.log('[ContentScript] 📨 MESSAGE RECEIVED:', message.type);
        logger.debug('Message received', { type: message.type });
        this.handleMessage(message, sender, sendResponse);
        return true;
      });
      console.log('[ContentScript] ✅ Message listener registered');

      // Notify background that we're ready
      chrome.runtime.sendMessage({
        type: MESSAGE_TYPES.CONTENT_SCRIPT_READY,
        url: window.location.href
      }, (response) => {
        if (chrome.runtime.lastError) {
          console.log('[ContentScript] ⚠️ Background response error:', chrome.runtime.lastError.message);
        } else {
          console.log('[ContentScript] ✅ Background acknowledged');
        }
      });

      logger.info('=== INIT COMPLETE ===');
      console.log('[ContentScript] ✅ INIT complete - Ready to receive messages');
    },

    /**
     * Start modal observer
     */
    startModalObserver() {
      logger.debug('Starting modal observer...');
      modalObserver = new MutationObserver(() => {
        _checkModal();
      });

      modalObserver.observe(document.body, {
        childList: true,
        subtree: true
      });

      _checkModal();
      logger.debug('Modal observer started');
    },

    /**
     * Handle incoming messages
     */
    async handleMessage(message, sender, sendResponse) {
      console.log('[ContentScript] 🔧 handleMessage called:', message.type);

      try {
        switch (message.type) {
          case MESSAGE_TYPES.PULL_PRODUCTS:
            console.log('[ContentScript] 📦 PULL_PRODUCTS command received');
            const result = await _pullProducts();
            console.log('[ContentScript] ✅ Pull complete, sending response');
            sendResponse(result);
            break;

          case MESSAGE_TYPES.CHECK_MODAL_STATE:
            console.log('[ContentScript] 🔍 CHECK_MODAL_STATE command received');
            const state = {
              isModalOpen: isModalOpen,
              currentTab: dom.getCurrentTab(),
              currentPage: dom.getCurrentPageNumber(),
              url: window.location.href
            };
            console.log('[ContentScript] Current state:', state);
            sendResponse({ success: true, data: state });
            break;

          default:
            console.log('[ContentScript] ❓ Unknown message type:', message.type);
            sendResponse({ success: false, error: 'Unknown message type' });
        }
      } catch (error) {
        console.error('[ContentScript] ❌ Message handling FAILED:', error);
        logger.error('Message handling failed', {
          type: message.type,
          error: error.message,
          stack: error.stack
        });
        sendResponse({ success: false, error: error.message });
      }
    },

    /**
     * Check if modal is open
     */
    checkModal() {
      _checkModal();
    },

    /**
     * Get current tab name
     */
    getCurrentTabName() {
      return dom.getCurrentTab();
    },

    /**
     * Get current page number
     */
    getCurrentPageNumber() {
      return dom.getCurrentPageNumber();
    },

    /**
     * Pull products from current page
     */
    async pullProducts() {
      return await _pullProducts();
    }
  };
}

// =====================================================
// INITIALIZE
// =====================================================

console.log('[ContentScript] Creating TikTokContentScript instance...');
const contentScript = createTikTokContentScript();
console.log('[ContentScript] Calling init()...');
contentScript.init();
console.log('[ContentScript] ==============================================');
console.log('[ContentScript] 🎉 CONTENT SCRIPT FULLY LOADED & READY');
console.log('[ContentScript] ==============================================');

// =====================================================
// EXPORTS (for module usage)
// =====================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    createLogger,
    createDOMUtils,
    createTikTokContentScript,
    SELECTORS,
    TAB_NAMES,
    DEFAULTS,
    MESSAGE_TYPES
  };
}

if (typeof window !== 'undefined') {
  window.createLogger = createLogger;
  window.createDOMUtils = createDOMUtils;
  window.createTikTokContentScript = createTikTokContentScript;
}
