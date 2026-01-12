/**
 * UI: Side Panel - Product List Component
 *
 * Product list display, selection, and management
 * Functional style - Factory function
 *
 * @author Claude (Oracle Framework)
 * @date 2025-12-28
 */

/**
 * Create product list component
 * @param {Object} dependencies - Injected dependencies
 * @returns {Object} Product list API
 */
function createProductList(dependencies = {}) {
  const {
    logger = (typeof createLogger !== 'undefined')
      ? createLogger('ProductList')
      : console,
    storage = (typeof createStorage !== 'undefined')
      ? createStorage('ProductList', { logger })
      : null
  } = dependencies;

  // Private state
  let products = [];
  let selectedIds = new Set();

  // ============================================================================
  // PRIVATE FUNCTIONS
  // ============================================================================

  function _createProductCard(product, index) {
    const card = document.createElement('div');
    card.className = 'product-card selected';
    card.dataset.productId = product.id;

    // Checkbox
    const checkbox = document.createElement('div');
    checkbox.className = 'product-card-checkbox';
    checkbox.innerHTML = `
      <input type="checkbox" checked data-product-id="${product.id}">
    `;

    // Content
    const content = document.createElement('div');
    content.className = 'product-card-content';

    const header = document.createElement('div');
    header.className = 'product-card-header';

    // Image
    const image = document.createElement('img');
    image.className = 'product-card-image';
    image.src = product.imageUrl;
    image.alt = product.name;
    image.onerror = (e) => {
      e.target.src = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect fill="%23f0f0f0" width="48" height="48"/><text x="50%" y="50%" text-anchor="middle" dy=".3em" fill="%23999" font-size="12">📦</text></svg>';
    };

    // Info
    const info = document.createElement('div');
    info.className = 'product-card-info';

    const name = document.createElement('div');
    name.className = 'product-card-name';
    name.textContent = `${index + 1}. ${product.name}`;
    name.title = product.name;

    const meta = document.createElement('div');
    meta.className = 'product-card-meta';
    meta.innerHTML = `
      <span>💰 ${product.price}</span>
      <span>📦 ${product.stock}</span>
      <span>#${product.code.slice(-6)}</span>
    `;

    info.appendChild(name);
    info.appendChild(meta);

    // Actions
    const actions = document.createElement('div');
    actions.className = 'product-card-actions';
    actions.innerHTML = `
      <button class="btn-icon-only danger" data-action="delete" data-product-id="${product.id}" title="Delete">
        🗑️
      </button>
    `;

    header.appendChild(image);
    header.appendChild(info);
    header.appendChild(actions);

    content.appendChild(header);

    card.appendChild(checkbox);
    card.appendChild(content);

    // Event listeners
    card.addEventListener('click', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.closest('.btn-icon-only')) {
        return;
      }
      _toggleSelection(product.id);
    });

    const checkboxEl = checkbox.querySelector('input');
    checkboxEl.addEventListener('change', () => {
      _toggleSelection(product.id);
    });

    const deleteBtn = actions.querySelector('[data-action="delete"]');
    deleteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      _deleteProduct(product.id);
    });

    return card;
  }

  function _toggleSelection(productId) {
    if (selectedIds.has(productId)) {
      selectedIds.delete(productId);
    } else {
      selectedIds.add(productId);
    }

    _updateCardState(productId);
    _updateCounter();

    // Notify listeners
    if (_onSelectionChange) {
      _onSelectionChange(Array.from(selectedIds));
    }
  }

  function _updateCardState(productId) {
    const card = document.querySelector(`.product-card[data-product-id="${productId}"]`);
    if (!card) return;

    const checkbox = card.querySelector('input[type="checkbox"]');
    const isSelected = selectedIds.has(productId);

    if (isSelected) {
      card.classList.add('selected');
      checkbox.checked = true;
    } else {
      card.classList.remove('selected');
      checkbox.checked = false;
    }
  }

  function _updateCounter() {
    const counter = document.querySelector('.selection-counter');
    if (!counter) return;

    const total = products.length;
    const selected = selectedIds.size;

    counter.textContent = `Selected: ${selected}/${total}`;

    // Update import button
    const btnImport = document.getElementById('btn-import');
    if (btnImport) {
      if (selected === 0) {
        btnImport.disabled = true;
        btnImport.innerHTML = '<span class="btn-icon">📥</span><span class="btn-label">Select Products to Import</span>';
      } else {
        btnImport.disabled = false;
        btnImport.innerHTML = `<span class="btn-icon">📥</span><span class="btn-label">Import ${selected} Products</span>`;
      }
    }
  }

  function _deleteProduct(productId) {
    logger.info('Deleting product', { productId });

    // Remove from array
    products = products.filter(p => p.id !== productId);
    selectedIds.delete(productId);

    // Remove from DOM
    const card = document.querySelector(`.product-card[data-product-id="${productId}"]`);
    if (card) {
      card.style.opacity = '0';
      card.style.transform = 'translateX(-20px)';
      setTimeout(() => card.remove(), 200);
    }

    _updateCounter();

    // Notify listeners
    if (_onDelete) {
      _onDelete(productId);
    }

    logger.info('Product deleted', { remaining: products.length });
  }

  // Callback storage
  let _onSelectionChange = null;
  let _onDelete = null;

  // ============================================================================
  // PUBLIC API
  // ============================================================================

  return {
    /**
     * Render product list
     * @param {Array} productsToRender - Products to render
     */
    render(productsToRender) {
      logger.info('Rendering product list', { count: productsToRender.length });

      // FIX: Merge with existing products instead of replacing
      // Use product.code as unique key to identify duplicates
      const existingProductMap = new Map(
        products.map(p => [p.code, p])
      );

      const newProductMap = new Map(
        productsToRender.map(p => [p.code, p])
      );

      // Merge: new products update/replace existing ones with same code
      let updatedCount = 0;
      let addedCount = 0;

      newProductMap.forEach((newProduct, code) => {
        if (existingProductMap.has(code)) {
          // Update existing product
          updatedCount++;
          logger.debug('Updating existing product', { code, id: newProduct.id });
        } else {
          // Add new product
          addedCount++;
          logger.debug('Adding new product', { code, id: newProduct.id });
        }
        existingProductMap.set(code, newProduct);
      });

      // Convert back to array
      products = Array.from(existingProductMap.values());

      // Keep selection state for products that still exist
      const newSelectedIds = new Set();
      selectedIds.forEach(id => {
        const product = products.find(p => p.id === id);
        if (product) {
          newSelectedIds.add(id);
        }
      });

      // Auto-select newly added products
      products.forEach(p => {
        if (!newSelectedIds.has(p.id)) {
          newSelectedIds.add(p.id);
        }
      });

      selectedIds = newSelectedIds;

      const container = document.getElementById('product-list-container');
      const listEl = document.getElementById('product-list');

      if (!listEl) {
        logger.warn('Product list element not found');
        return;
      }

      // Clear existing
      listEl.innerHTML = '';

      // Render each product
      products.forEach((product, index) => {
        const card = _createProductCard(product, index);
        listEl.appendChild(card);
      });

      // Update counter
      _updateCounter();

      // Show container
      if (container) {
        container.style.display = 'block';
      }

      logger.info('Product list rendered', {
        total: products.length,
        updated: updatedCount,
        added: addedCount,
        selected: selectedIds.size
      });
    },

    /**
     * Select all products
     */
    selectAll() {
      logger.info('Selecting all products');
      products.forEach(p => selectedIds.add(p.id));

      document.querySelectorAll('.product-card').forEach(card => {
        const productId = card.dataset.productId;
        _updateCardState(productId);
      });

      _updateCounter();
    },

    /**
     * Clear all selections
     */
    clearSelection() {
      logger.info('Clearing selection');
      selectedIds.clear();

      document.querySelectorAll('.product-card').forEach(card => {
        const productId = card.dataset.productId;
        _updateCardState(productId);
      });

      _updateCounter();
    },

    /**
     * Get selected products
     * @returns {Array} Selected products
     */
    getSelected() {
      return products.filter(p => selectedIds.has(p.id));
    },

    /**
     * Get selected IDs
     * @returns {Array} Selected product IDs
     */
    getSelectedIds() {
      return Array.from(selectedIds);
    },

    /**
     * Get all products
     * @returns {Array} All products
     */
    getProducts() {
      return products;
    },

    /**
     * Clear the list
     */
    clear() {
      logger.info('Clearing product list');
      products = [];
      selectedIds.clear();

      const listEl = document.getElementById('product-list');
      if (listEl) {
        listEl.innerHTML = '';
      }

      _updateCounter();
    },

    /**
     * Set selection change callback
     * @param {Function} callback - Callback function
     */
    onSelectionChange(callback) {
      _onSelectionChange = callback;
    },

    /**
     * Set delete callback
     * @param {Function} callback - Callback function
     */
    onDelete(callback) {
      _onDelete = callback;
    },

    /**
     * Mark product as imported (1 Tab Flow)
     * @param {string} productId - Product ID
     */
    markAsImported(productId) {
      logger.info('Marking product as imported', { productId });

      // Remove from selected
      if (selectedIds.has(productId)) {
        selectedIds.delete(productId);
      }

      // Update card UI
      const card = document.querySelector(`.product-card[data-product-id="${productId}"]`);
      if (card) {
        // Add imported class
        card.classList.add('imported');

        // Disable checkbox
        const checkbox = card.querySelector('input[type="checkbox"]');
        if (checkbox) {
          checkbox.checked = false;
          checkbox.disabled = true;
        }

        // Remove selected styling
        card.classList.remove('selected');
      }

      // Update counter
      _updateCounter();

      logger.debug('Product marked as imported', { productId });
    }
  };
}

// ============================================================================
// EXPORTS
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createProductList };
}

if (typeof window !== 'undefined') {
  window.createProductList = createProductList;
}
