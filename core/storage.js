/**
 * Core: Storage
 *
 * Factory function for Chrome storage operations
 * Functional style - No classes
 *
 * Supports both:
 * 1. Functional API (for service workers - storageGet, storageSet)
 * 2. Factory API (for sidepanel/modules - createStorage)
 *
 * @author Claude (Oracle Framework)
 * @date 2025-12-28
 */

// Load logger (if available in same context)
// For service workers, logger should be loaded first via importScripts
// For modules, logger is imported

// ============================================================================
// STORAGE KEYS (Unified)
// ============================================================================

const STORAGE_KEYS = {
  PRODUCTS: 'products',
  METADATA: 'metadata',
  SETTINGS: 'settings',
  FLOW_URLS: 'flowUrls',
  VIDEOS: 'videos',
  POSTS: 'posts',
  FLOW_AUTOMATION: 'flowAutomation',
  STOP_FLOW: 'stopFlowAutomation',
  VIDEO_AUTOMATION: 'videoAutomation',
  STOP_VIDEO: 'stopVideoAutomation',
  GLOBAL_CHARACTER: 'globalCharacter'
};

// Export STORAGE_KEYS globally (for backward compatibility)
if (typeof window !== 'undefined' && typeof window.STORAGE_KEYS === 'undefined') {
  window.STORAGE_KEYS = STORAGE_KEYS;
}

if (typeof self !== 'undefined' && typeof self.STORAGE_KEYS === 'undefined') {
  self.STORAGE_KEYS = STORAGE_KEYS;
}

// ============================================================================
// FUNCTIONAL API (for service workers / importScripts)
// ============================================================================

/**
 * Get data from chrome.storage.local
 * @param {string|string[]} keys - Storage key(s) to retrieve
 * @returns {Promise<Object>} Storage data
 */
async function storageGet(keys) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(keys, (data) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
      } else {
        resolve(data);
      }
    });
  });
}

/**
 * Set data to chrome.storage.local
 * @param {Object} data - Data to store
 * @returns {Promise<void>}
 */
async function storageSet(data) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set(data, () => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
      } else {
        resolve();
      }
    });
  });
}

/**
 * Remove data from chrome.storage.local
 * @param {string|string[]} keys - Key(s) to remove
 * @returns {Promise<void>}
 */
async function storageRemove(keys) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.remove(keys, () => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
      } else {
        resolve();
      }
    });
  });
}

/**
 * Clear all data from chrome.storage.local
 * @returns {Promise<void>}
 */
async function storageClear() {
  return new Promise((resolve, reject) => {
    chrome.storage.local.clear(() => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
      } else {
        resolve();
      }
    });
  });
}

/**
 * Get all data from chrome.storage.local
 * @returns {Promise<Object>} All storage data
 */
async function storageGetAll() {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(null, (data) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
      } else {
        resolve(data);
      }
    });
  });
}

// ============================================================================
// FACTORY API (for sidepanel / ES6 modules)
// ============================================================================

/**
 * Create a storage instance with helper methods
 * @param {string} context - Storage context for logging
 * @param {Object} dependencies - Injected dependencies
 * @returns {Object} Storage API
 */
function createStorage(context = 'Storage', dependencies = {}) {
  // Dependencies with defaults
  const {
    logger = (typeof createLogger !== 'undefined')
      ? createLogger(context)
      : console,
    autoLog = true
  } = dependencies;

  // Private: Log with auto-log check
  function _log(level, method, data = {}) {
    if (!autoLog) return;
    const fn = logger[level] || logger.log;
    fn.call(logger, method, data);
  }

  // Public API
  return {
    /**
     * Get all data from storage
     * @returns {Promise<Object>} All stored data
     */
    async getAll() {
      try {
        const data = await storageGetAll();
        _log('debug', 'Retrieved all data');
        return data;
      } catch (error) {
        _log('error', 'Failed to get all storage', { error: error.message });
        throw error;
      }
    },

    /**
     * Get specific keys from storage
     * @param {string|Array<string>} keys - Storage keys
     * @returns {Promise<Object>} Stored data
     */
    async get(keys) {
      try {
        const data = await storageGet(keys);
        _log('debug', 'Retrieved keys', { keys });
        return data;
      } catch (error) {
        _log('error', 'Failed to get keys', { keys, error: error.message });
        throw error;
      }
    },

    /**
     * Set data to storage
     * @param {Object} data - Data to store
     * @returns {Promise<void>}
     */
    async set(data) {
      try {
        await storageSet(data);
        _log('debug', 'Data saved', { keys: Object.keys(data) });
      } catch (error) {
        _log('error', 'Failed to set storage', { error: error.message });
        throw error;
      }
    },

    /**
     * Clear all data from storage
     * @returns {Promise<void>}
     */
    async clear() {
      try {
        await storageClear();
        _log('info', 'Storage cleared');
      } catch (error) {
        _log('error', 'Failed to clear storage', { error: error.message });
        throw error;
      }
    },

    // =====================================================
    // PRODUCT METHODS
    // =====================================================

    /**
     * Get products from storage
     * @returns {Promise<Array>} Products array
     */
    async getProducts() {
      try {
        const data = await storageGet(STORAGE_KEYS.PRODUCTS);
        return data[STORAGE_KEYS.PRODUCTS] || [];
      } catch (error) {
        _log('error', 'Failed to get products', { error: error.message });
        throw error;
      }
    },

    /**
     * Save products to storage with metadata
     * @param {Array} products - Products array
     * @returns {Promise<void>}
     */
    async setProducts(products) {
      _log('info', 'Saving products', { count: products.length });

      try {
        const existingData = await storageGet(STORAGE_KEYS.METADATA);
        const existingMetadata = existingData[STORAGE_KEYS.METADATA] || {};

        const metadata = {
          scrapedAt: new Date().toISOString(),
          totalCount: products.length,
          flowProjectsCreated: existingMetadata.flowProjectsCreated || 0,
          flowProjectsPending: products.length
        };

        await storageSet({
          [STORAGE_KEYS.PRODUCTS]: products,
          [STORAGE_KEYS.METADATA]: metadata
        });

        _log('info', 'Products saved successfully', { count: products.length });
      } catch (error) {
        _log('error', 'Failed to save products', { error: error.message });
        throw error;
      }
    },

    /**
     * Import products (upsert mode)
     * @param {Array} products - Products to import
     * @returns {Promise<Object>} Import result
     */
    async importProducts(products) {
      _log('info', 'Importing products (upsert)', { count: products.length });

      try {
        const existingData = await storageGet(STORAGE_KEYS.PRODUCTS);
        const existingProducts = existingData[STORAGE_KEYS.PRODUCTS] || [];

        // FIX: Use product.code as key instead of p.id
        // because p.id changes on each pull, but code is constant
        const productMap = new Map(
          existingProducts.map(p => [p.code, p])
        );

        let updatedCount = 0;
        let addedCount = 0;

        products.forEach(p => {
          if (productMap.has(p.code)) {
            updatedCount++;
          } else {
            addedCount++;
          }
          productMap.set(p.code, p);
        });

        const allProducts = Array.from(productMap.values());

        const existingMetadata = await this.getMetadata();
        const metadata = {
          scrapedAt: new Date().toISOString(),
          totalCount: allProducts.length,
          flowProjectsCreated: existingMetadata.flowProjectsCreated || 0,
          flowProjectsPending: allProducts.length
        };

        await storageSet({
          [STORAGE_KEYS.PRODUCTS]: allProducts,
          [STORAGE_KEYS.METADATA]: metadata
        });

        _log('info', 'Import completed', {
          added: addedCount,
          updated: updatedCount,
          total: allProducts.length
        });

        return { addedCount, updatedCount, totalCount: allProducts.length };
      } catch (error) {
        _log('error', 'Import failed', { error: error.message });
        throw error;
      }
    },

    /**
     * Delete product(s) by ID(s)
     * @param {string|string[]} productIds - Product ID(s) to delete
     * @returns {Promise<number>} Number of products deleted
     */
    async deleteProducts(productIds) {
      const idsToDelete = Array.isArray(productIds) ? productIds : [productIds];

      _log('info', 'Deleting products', { count: idsToDelete.length });

      try {
        const products = await this.getProducts();
        const filtered = products.filter(p => !idsToDelete.includes(p.id));
        const deletedCount = products.length - filtered.length;

        await storageSet({ [STORAGE_KEYS.PRODUCTS]: filtered });

        _log('info', 'Products deleted', { count: deletedCount });
        return deletedCount;
      } catch (error) {
        _log('error', 'Failed to delete products', { error: error.message });
        throw error;
      }
    },

    /**
     * Delete a single product
     * @param {string} productId - Product ID to delete
     * @returns {Promise<void>}
     */
    async deleteProduct(productId) {
      try {
        const products = await this.getProducts();
        const filtered = products.filter(p => p.id !== productId);

        await storageSet({ [STORAGE_KEYS.PRODUCTS]: filtered });

        const metadata = await this.getMetadata();
        metadata.importedCount = filtered.length;
        metadata.flowProjectsPending = filtered.filter(p => !p.flowProjectUrl).length;

        await storageSet({ [STORAGE_KEYS.METADATA]: metadata });

        _log('info', 'Product deleted', { productId, remaining: filtered.length });
      } catch (error) {
        _log('error', 'Failed to delete product', { error: error.message });
        throw error;
      }
    },

    /**
     * Update specific fields for a product
     * @param {string} productId - Product ID
     * @param {Object} updates - Fields to update
     * @returns {Promise<void>}
     */
    async updateProduct(productId, updates) {
      try {
        const products = await this.getProducts();
        const product = products.find(p => p.id === productId);

        if (product) {
          Object.assign(product, updates);
          await storageSet({ [STORAGE_KEYS.PRODUCTS]: products });
          _log('info', 'Product updated', { productId, fields: Object.keys(updates) });
        } else {
          _log('error', 'Product not found for update', { productId });
          throw new Error(`Product ${productId} not found`);
        }
      } catch (error) {
        _log('error', 'Failed to update product', { error: error.message });
        throw error;
      }
    },

    /**
     * Update character image for a product
     * @param {string} productId - Product ID
     * @param {string|null} characterImageUrl - Base64 data URL or null
     * @returns {Promise<void>}
     */
    async updateProductCharacter(productId, characterImageUrl) {
      try {
        const products = await this.getProducts();
        const product = products.find(p => p.id === productId);

        if (product) {
          product.characterImageUrl = characterImageUrl;
          await storageSet({ [STORAGE_KEYS.PRODUCTS]: products });
          _log('info', 'Product character updated', { productId, hasCharacter: !!characterImageUrl });
        } else {
          _log('warn', 'Product not found for character update', { productId });
        }
      } catch (error) {
        _log('error', 'Failed to update product character', { error: error.message });
        throw error;
      }
    },

    /**
     * Update highlights for a product
     * @param {string} productId - Product ID
     * @param {string} highlights - Highlights text
     * @returns {Promise<void>}
     */
    async updateProductHighlights(productId, highlights) {
      try {
        const products = await this.getProducts();
        const product = products.find(p => p.id === productId);

        if (product) {
          product.highlights = highlights;
          await storageSet({ [STORAGE_KEYS.PRODUCTS]: products });
          _log('debug', 'Product highlights updated', { productId });
        } else {
          _log('warn', 'Product not found for highlights update', { productId });
        }
      } catch (error) {
        _log('error', 'Failed to update product highlights', { error: error.message });
        throw error;
      }
    },

    // =====================================================
    // METADATA METHODS
    // =====================================================

    /**
     * Get metadata from storage
     * @returns {Promise<Object>} Metadata object
     */
    async getMetadata() {
      try {
        const data = await storageGet(STORAGE_KEYS.METADATA);
        return data[STORAGE_KEYS.METADATA] || {};
      } catch (error) {
        _log('error', 'Failed to get metadata', { error: error.message });
        throw error;
      }
    },

    /**
     * Save metadata to storage
     * @param {Object} metadata - Metadata object
     * @returns {Promise<void>}
     */
    async setMetadata(metadata) {
      try {
        await storageSet({ [STORAGE_KEYS.METADATA]: metadata });
        _log('debug', 'Metadata updated');
      } catch (error) {
        _log('error', 'Failed to save metadata', { error: error.message });
        throw error;
      }
    },

    /**
     * Update metadata fields
     * @param {Object} updates - Fields to update
     * @returns {Promise<void>}
     */
    async updateMetadata(updates) {
      try {
        const metadata = await this.getMetadata();
        const updated = { ...metadata, ...updates };
        await storageSet({ [STORAGE_KEYS.METADATA]: updated });
        _log('debug', 'Metadata updated', { updates });
      } catch (error) {
        _log('error', 'Failed to update metadata', { error: error.message });
        throw error;
      }
    },

    // =====================================================
    // SELECTED PRODUCTS
    // =====================================================

    /**
     * Get selected products by IDs
     * @param {Array<string>} productIds - Product IDs to select
     * @returns {Promise<Array>} Selected products
     */
    async getSelectedProducts(productIds) {
      try {
        const products = await this.getProducts();
        return products.filter(p => productIds.includes(p.id));
      } catch (error) {
        _log('error', 'Failed to get selected products', { error: error.message });
        throw error;
      }
    }
  };
}

// ============================================================================
// EXPORTS
// ============================================================================

// CommonJS
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    // Constants
    STORAGE_KEYS,

    // Factory
    createStorage,

    // Functional API
    storageGet,
    storageSet,
    storageRemove,
    storageClear,
    storageGetAll
  };
}

// Browser / service worker globals
if (typeof window !== 'undefined') {
  window.STORAGE_KEYS = STORAGE_KEYS;
  window.createStorage = createStorage;
  window.storageGet = storageGet;
  window.storageSet = storageSet;
  window.storageRemove = storageRemove;
  window.storageClear = storageClear;
  window.storageGetAll = storageGetAll;
}

if (typeof self !== 'undefined') {
  self.STORAGE_KEYS = STORAGE_KEYS;
  self.createStorage = createStorage;
  self.storageGet = storageGet;
  self.storageSet = storageSet;
  self.storageRemove = storageRemove;
  self.storageClear = storageClear;
  self.storageGetAll = storageGetAll;
}
