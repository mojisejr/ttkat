/**
 * Core: DOM Utilities
 *
 * Factory function for DOM manipulation and element interaction
 * Functional style - No classes
 *
 * @author Claude (Oracle Framework)
 * @date 2025-12-28
 */

// Load constants (will be available if loaded via manifest)
// For modules, should be imported separately

// ============================================================================
// UTILITY FUNCTIONS (Pure functions, no factory needed)
// ============================================================================

/**
 * Sleep helper function
 * @param {number} ms - Milliseconds to sleep
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Generate a unique ID
 * @returns {string} Unique identifier
 */
function generateId() {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Generate a short ID
 * @returns {string} Short identifier
 */
function generateShortId() {
  return Math.random().toString(36).substr(2, 6);
}

// ============================================================================
// FACTORY FUNCTION
// ============================================================================

/**
 * Create DOM utilities instance
 * @param {Object} dependencies - Injected dependencies
 * @returns {Object} DOM utilities API
 */
function createDOMUtils(dependencies = {}) {
  const {
    logger = (typeof createLogger !== 'undefined')
      ? createLogger('DOM')
      : console,
    selectors = {}
  } = dependencies;

  // Private: Log with context
  function _log(level, method, data = {}) {
    const fn = logger[level] || logger.log;
    fn.call(logger, method, data);
  }

  // Public API
  return {
    /**
     * Wait for element to appear in DOM
     * @param {string} selector - CSS selector
     * @param {number} timeout - Timeout in milliseconds
     * @returns {Promise<Element|null>} Found element or null
     */
    async waitForElement(selector, timeout = 5000) {
      const startTime = Date.now();

      while (Date.now() - startTime < timeout) {
        const element = document.querySelector(selector);
        if (element) {
          _log('debug', 'Element found', { selector });
          return element;
        }
        await sleep(100);
      }

      _log('warn', 'Element not found', { selector, timeout });
      return null;
    },

    /**
     * Wait for elements to appear in DOM
     * @param {string} selector - CSS selector
     * @param {number} minCount - Minimum number of elements
     * @param {number} timeout - Timeout in milliseconds
     * @returns {Promise<NodeList>} Found elements
     */
    async waitForElements(selector, minCount = 1, timeout = 5000) {
      const startTime = Date.now();

      while (Date.now() - startTime < timeout) {
        const elements = document.querySelectorAll(selector);
        if (elements.length >= minCount) {
          _log('debug', 'Elements found', { selector, count: elements.length });
          return elements;
        }
        await sleep(100);
      }

      _log('warn', 'Not enough elements', {
        selector,
        minCount,
        actualCount: document.querySelectorAll(selector).length,
        timeout
      });
      return document.querySelectorAll(selector);
    },

    /**
     * Click element with human-like delay
     * @param {Element} element - Element to click
     * @param {number} delay - Delay before click in milliseconds
     */
    async clickElement(element, delay = 100) {
      await sleep(delay);
      element.click();
      _log('debug', 'Element clicked', {
        tagName: element.tagName,
        className: element.className
      });
    },

    /**
     * Type text into input with human-like delay
     * @param {HTMLInputElement} input - Input element
     * @param {string} text - Text to type
     * @param {number} delay - Delay between keystrokes in milliseconds
     */
    async typeText(input, text, delay = 50) {
      input.focus();
      input.value = '';

      for (const char of text) {
        input.value += char;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await sleep(delay);
      }

      _log('debug', 'Text typed', { text, length: text.length });
    },

    /**
     * Check if element is visible
     * @param {Element} element - Element to check
     * @returns {boolean} True if visible
     */
    isVisible(element) {
      if (!element) return false;
      return element.offsetParent !== null;
    },

    /**
     * Check if element is in viewport
     * @param {Element} element - Element to check
     * @returns {boolean} True if in viewport
     */
    isInViewport(element) {
      if (!this.isVisible(element)) return false;

      const rect = element.getBoundingClientRect();
      return (
        rect.top >= 0 &&
        rect.left >= 0 &&
        rect.bottom <= window.innerHeight &&
        rect.right <= window.innerWidth
      );
    },

    /**
     * Scroll element into view
     * @param {Element} element - Element to scroll
     * @param {string} block - Block alignment (start, center, end, nearest)
     */
    async scrollIntoView(element, block = 'center') {
      element.scrollIntoView({ behavior: 'smooth', block });
      await sleep(200);
    },

    /**
     * Get current active tab name (for TikTok product modal)
     * @param {Object} tabSelectors - Selector object for tabs
     * @returns {string|null} Tab name
     */
    getCurrentTab(tabSelectors = {}) {
      const { myShop, showcase } = tabSelectors;

      // Check for active state on My shop tab
      if (myShop) {
        const myShopTab = document.querySelector(myShop);
        const isMyShopActive = myShopTab?.classList.contains('TUXTabBar-itemTitle--active') ||
                              myShopTab?.querySelector('.TUXTabBar-itemTitle--active');
        if (isMyShopActive) return 'my-shop';
      }

      // Check for active state on Showcase tab
      if (showcase) {
        const showcaseTab = document.querySelector(showcase);
        const isShowcaseActive = showcaseTab?.classList.contains('TUXTabBar-itemTitle--active') ||
                                showcaseTab?.querySelector('.TUXTabBar-itemTitle--active');
        if (isShowcaseActive) return 'showcase';
      }

      return null;
    },

    /**
     * Get current page number from pagination
     * @param {string} activeSelector - Selector for active page
     * @returns {number} Current page number
     */
    getCurrentPageNumber(activeSelector = '.tiktok-pagination-item-is-active') {
      const activePage = document.querySelector(activeSelector);
      if (activePage) {
        const pageNum = parseInt(activePage.textContent.trim());
        return !isNaN(pageNum) ? pageNum : 1;
      }
      return 1;
    },

    /**
     * Wait for product table to be stable
     * @param {string} rowSelector - Selector for table rows
     * @param {number} maxRetries - Maximum retry attempts
     * @returns {Promise<void>}
     */
    async waitForTableStable(rowSelector = '.product-tb-row', maxRetries = 10) {
      await sleep(500);

      let prevRowCount = 0;
      let stableCount = 0;

      for (let i = 0; i < maxRetries; i++) {
        const rows = document.querySelectorAll(rowSelector);
        const rowCount = rows.length;

        if (rowCount === prevRowCount && rowCount > 0) {
          stableCount++;
          if (stableCount >= 2) {
            _log('debug', 'Table is stable', { rowCount });
            return;
          }
        } else if (rowCount > 0) {
          prevRowCount = rowCount;
          stableCount = 0;
        }

        await sleep(200);
      }

      _log('debug', 'Table stability timeout');
    },

    /**
     * Get text content from element
     * @param {Element} element - Element to get text from
     * @returns {string} Text content
     */
    getText(element) {
      return element?.textContent?.trim() || '';
    },

    /**
     * Get attribute from element
     * @param {Element} element - Element to get attribute from
     * @param {string} attr - Attribute name
     * @returns {string|null} Attribute value
     */
    getAttr(element, attr) {
      return element?.getAttribute(attr);
    },

    /**
     * Find element by selector within parent
     * @param {Element} parent - Parent element
     * @param {string} selector - CSS selector
     * @returns {Element|null} Found element or null
     */
    find(parent, selector) {
      return parent?.querySelector(selector);
    },

    /**
     * Find all elements by selector within parent
     * @param {Element} parent - Parent element
     * @param {string} selector - CSS selector
     * @returns {NodeList} Found elements
     */
    findAll(parent, selector) {
      return parent?.querySelectorAll(selector) || [];
    },

    /**
     * Check if element has class
     * @param {Element} element - Element to check
     * @param {string} className - Class name to check
     * @returns {boolean} True if has class
     */
    hasClass(element, className) {
      return element?.classList?.contains(className) || false;
    },

    /**
     * Add class to element
     * @param {Element} element - Element to modify
     * @param {string} className - Class name to add
     */
    addClass(element, className) {
      element?.classList?.add(className);
    },

    /**
     * Remove class from element
     * @param {Element} element - Element to modify
     * @param {string} className - Class name to remove
     */
    removeClass(element, className) {
      element?.classList?.remove(className);
    },

    /**
     * Toggle class on element
     * @param {Element} element - Element to modify
     * @param {string} className - Class name to toggle
     */
    toggleClass(element, className) {
      element?.classList?.toggle(className);
    },

    /**
     * Set element style
     * @param {Element} element - Element to modify
     * @param {string} property - CSS property
     * @param {string} value - CSS value
     */
    setStyle(element, property, value) {
      if (element?.style) {
        element.style[property] = value;
      }
    },

    /**
     * Get element style
     * @param {Element} element - Element to query
     * @param {string} property - CSS property
     * @returns {string} CSS value
     */
    getStyle(element, property) {
      return element?.style?.[property] || getComputedStyle(element)?.[property] || '';
    },

    /**
     * Create element with attributes
     * @param {string} tag - HTML tag name
     * @param {Object} attributes - Element attributes
     * @param {string} content - Inner content
     * @returns {Element} Created element
     */
    create(tag, attributes = {}, content = '') {
      const element = document.createElement(tag);

      Object.entries(attributes).forEach(([key, value]) => {
        if (key === 'className') {
          element.className = value;
        } else if (key === 'dataset') {
          Object.entries(value).forEach(([dataKey, dataValue]) => {
            element.dataset[dataKey] = dataValue;
          });
        } else {
          element.setAttribute(key, value);
        }
      });

      if (content) {
        element.innerHTML = content;
      }

      return element;
    },

    /**
     * Remove element from DOM
     * @param {Element} element - Element to remove
     */
    remove(element) {
      element?.remove();
    }
  };
}

// ============================================================================
// CONVENIENCE PURE FUNCTIONS (can use without factory)
// ============================================================================

/**
 * Wait for element (convenience function)
 * @param {string} selector - CSS selector
 * @param {number} timeout - Timeout in milliseconds
 * @returns {Promise<Element|null>} Found element or null
 */
async function waitForElement(selector, timeout = 5000) {
  return createDOMUtils().waitForElement(selector, timeout);
}

/**
 * Sleep (convenience export)
 * @param {number} ms - Milliseconds to sleep
 * @returns {Promise<void>}
 */
async function delay(ms) {
  return sleep(ms);
}

// ============================================================================
// EXPORTS
// ============================================================================

// CommonJS
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    // Factory
    createDOMUtils,

    // Pure functions
    sleep,
    generateId,
    generateShortId,
    waitForElement,
    delay
  };
}

// Browser / service worker globals
if (typeof window !== 'undefined') {
  window.createDOMUtils = createDOMUtils;
  window.sleep = sleep;
  window.generateId = generateId;
  window.generateShortId = generateShortId;
  window.waitForElement = waitForElement;
  window.delay = delay;
}

if (typeof self !== 'undefined') {
  self.createDOMUtils = createDOMUtils;
  self.sleep = sleep;
  self.generateId = generateId;
  self.generateShortId = generateShortId;
  self.waitForElement = waitForElement;
  self.delay = delay;
}
