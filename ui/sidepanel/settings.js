/**
 * UI: Side Panel - Settings Component
 *
 * Settings management (OpenAI API key, etc.)
 * Functional style - Factory function
 *
 * @author Claude (Oracle Framework)
 * @date 2025-12-28
 */

/**
 * Create settings manager component
 * @param {Object} dependencies - Injected dependencies
 * @returns {Object} Settings API
 */
function createSettingsManager(dependencies = {}) {
  const {
    storage = (typeof createStorage !== 'undefined')
      ? createStorage('Settings')
      : null
  } = dependencies;

  // Private state
  let currentSettings = null;
  const STORAGE_KEY = 'tiktok_shop_settings';

  // ============================================================================
  // PRIVATE FUNCTIONS
  // ============================================================================

  function _getDefaultSettings() {
    return {
      openaiApiKey: '',
      openaiModel: 'gpt-4o-mini',
      autoGenerate: true,
      maxRetries: 3,
      timeout: 30000
    };
  }

  async function _load() {
    if (!storage) {
      log('Storage not available', 'Settings', 'warn');
      currentSettings = _getDefaultSettings();
      return currentSettings;
    }

    try {
      console.log('[DEBUG-SETTINGS] Loading from storage key:', STORAGE_KEY);
      console.log('[DEBUG-SETTINGS] storage.getAll() to see all keys...');

      // เพิ่ม: ดูทุก keys ใน storage
      const allData = await storage.getAll();
      console.log('[DEBUG-SETTINGS] ALL storage data:', allData);
      console.log('[DEBUG-SETTINGS] ALL keys:', Object.keys(allData));

      const data = await storage.get(STORAGE_KEY);
      console.log('[DEBUG-SETTINGS] Raw storage data from get(STORAGE_KEY):', data);
      console.log('[DEBUG-SETTINGS] data[STORAGE_KEY]:', data[STORAGE_KEY]);
      console.log('[DEBUG-SETTINGS] Typeof data:', typeof data);
      console.log('[DEBUG-SETTINGS] data keys:', Object.keys(data));

      currentSettings = data[STORAGE_KEY] || _getDefaultSettings();

      console.log('[DEBUG-SETTINGS] currentSettings after load:', currentSettings);
      console.log('[DEBUG-SETTINGS] openaiApiKey exists?', !!currentSettings?.openaiApiKey);
      console.log('[DEBUG-SETTINGS] openaiApiKey length:', currentSettings?.openaiApiKey?.length || 0);
      console.log('[DEBUG-SETTINGS] openaiApiKey (last 4):', currentSettings?.openaiApiKey ? '***' + currentSettings.openaiApiKey.slice(-4) : 'NONE');

      log('Settings loaded', 'Settings', 'info', currentSettings);
      return currentSettings;
    } catch (error) {
      console.error('[DEBUG-SETTINGS] Error loading settings:', error);
      log('Failed to load settings', 'Settings', 'error', { error: error.message });
      currentSettings = _getDefaultSettings();
      return currentSettings;
    }
  }

  async function _save(settings) {
    if (!storage) {
      log('Storage not available', 'Settings', 'warn');
      return;
    }

    try {
      currentSettings = { ...currentSettings, ...settings };
      await storage.set({ [STORAGE_KEY]: currentSettings });
      log('Settings saved', 'Settings', 'info', currentSettings);

      // Notify listeners
      if (_onChange) {
        _onChange(currentSettings);
      }

      return currentSettings;
    } catch (error) {
      log('Failed to save settings', 'Settings', 'error', { error: error.message });
      throw error;
    }
  }

  function _render() {
    if (!currentSettings) return;

    // API Key - FIXED: Matches HTML ID 'api-key-input'
    const apiKeyInput = document.getElementById('api-key-input');
    if (apiKeyInput) {
      apiKeyInput.value = currentSettings.openaiApiKey || '';
    }

    // Model - FIXED: Matches HTML ID 'model-select'
    const modelSelect = document.getElementById('model-select');
    if (modelSelect) {
      modelSelect.value = currentSettings.openaiModel || 'gpt-4o-mini';
    }

    // Note: Auto generate, max retries, timeout removed - not in current HTML
    // Can be added back if HTML is updated with these fields
  }

  function _showStatus(type, message) {
    const statusEl = document.getElementById('settings-status');
    if (statusEl) {
      statusEl.textContent = message;
      statusEl.className = `status ${type}`;
      setTimeout(() => {
        statusEl.textContent = '';
        statusEl.className = 'status';
      }, 3000);
    }
  }

  async function _loadUsageStats() {
    if (!storage) {
      return {
        totalTokens: 0,
        promptTokens: 0,
        completionTokens: 0,
        requests: 0,
        estimatedCost: 0
      };
    }

    try {
      const data = await storage.get('usageStats');
      return data.usageStats || {
        totalTokens: 0,
        promptTokens: 0,
        completionTokens: 0,
        requests: 0,
        estimatedCost: 0,
        lastUsed: null
      };
    } catch (error) {
      log('Failed to load usage stats', 'Settings', 'error', { error: error.message });
      return {
        totalTokens: 0,
        promptTokens: 0,
        completionTokens: 0,
        requests: 0,
        estimatedCost: 0
      };
    }
  }

  function _updateUsageUI(stats) {
    const tokensEl = document.getElementById('stat-tokens');
    const requestsEl = document.getElementById('stat-requests');
    const costEl = document.getElementById('stat-cost');
    const lastUsedEl = document.getElementById('stat-last-used');

    if (tokensEl) tokensEl.textContent = stats.totalTokens.toLocaleString();
    if (requestsEl) requestsEl.textContent = stats.requests;
    if (costEl) costEl.textContent = `$${stats.estimatedCost.toFixed(4)}`;
    if (lastUsedEl) {
      if (stats.lastUsed) {
        const date = new Date(stats.lastUsed);
        lastUsedEl.textContent = date.toLocaleString();
      } else {
        lastUsedEl.textContent = 'Never';
      }
    }
  }

  // Callback storage
  let _onChange = null;

  // ============================================================================
  // PUBLIC API
  // ============================================================================

  return {
    /**
     * Initialize settings
     */
    async init() {
      log('Initializing settings', 'Settings', 'info');

      await _load();
      _setupEventListeners();
      _render();

      log('Settings initialized', 'Settings', 'info');
    },

    /**
     * Load settings from storage
     */
    async load() {
      return await _load();
    },

    /**
     * Get current settings
     * @returns {Object} Current settings
     */
    getSettings() {
      return currentSettings;
    },

    /**
     * Update settings
     * @param {Object} updates - Settings to update
     */
    async update(updates) {
      return await _save(updates);
    },

    /**
     * Save API key
     * @param {string} apiKey - OpenAI API key
     */
    async saveApiKey(apiKey) {
      log('Saving API key', 'Settings', 'info');

      try {
        await _save({ openaiApiKey: apiKey.trim() });
        _showStatus('success', 'API key saved');
        return true;
      } catch (error) {
        _showStatus('error', 'Failed to save API key');
        return false;
      }
    },

    /**
     * Save model
     * @param {string} model - Model name
     */
    async saveModel(model) {
      log('Saving model', 'Settings', 'info', { model });
      await _save({ openaiModel: model });
      return true;
    },

    /**
     * Get API key
     * @returns {string} API key
     */
    getApiKey() {
      const key = currentSettings?.openaiApiKey || '';
      console.log('[DEBUG-SETTINGS] getApiKey() called');
      console.log('[DEBUG-SETTINGS] currentSettings:', currentSettings);
      console.log('[DEBUG-SETTINGS] returning key (last 4):', key ? '***' + key.slice(-4) : 'NONE');
      return key;
    },

    /**
     * Get model
     * @returns {string} Model name
     */
    getModel() {
      return currentSettings?.openaiModel || 'gpt-4o-mini';
    },

    /**
     * Validate settings
     * @returns {Object} Validation result
     */
    validate() {
      const errors = [];
      const warnings = [];

      if (!currentSettings?.openaiApiKey) {
        errors.push('OpenAI API key is required');
      }

      if (currentSettings?.openaiApiKey && currentSettings.openaiApiKey.length < 20) {
        errors.push('API key seems too short');
      }

      if (!currentSettings?.openaiModel) {
        warnings.push('No model selected, using default');
      }

      return {
        valid: errors.length === 0,
        errors,
        warnings
      };
    },

    /**
     * Set change callback
     * @param {Function} callback - Callback function
     */
    onChange(callback) {
      _onChange = callback;
    },

    /**
     * Update usage statistics
     * @param {Object} usage - Usage data from OpenAI API
     * @param {number} usage.total_tokens - Total tokens used
     * @param {number} usage.prompt_tokens - Prompt tokens used
     * @param {number} usage.completion_tokens - Completion tokens used
     */
    async updateUsage(usage) {
      log('Updating usage stats', 'Settings', 'info', usage);

      try {
        const currentStats = await _loadUsageStats();

        currentStats.totalTokens += usage.total_tokens || 0;
        currentStats.promptTokens += usage.prompt_tokens || 0;
        currentStats.completionTokens += usage.completion_tokens || 0;
        currentStats.requests += 1;
        currentStats.lastUsed = new Date().toISOString();

        // Calculate cost (gpt-4o-mini pricing: $0.15/1M input, $0.60/1M output)
        const inputCost = (usage.prompt_tokens || 0) / 1000000 * 0.15;
        const outputCost = (usage.completion_tokens || 0) / 1000000 * 0.60;
        currentStats.estimatedCost = currentStats.estimatedCost + inputCost + outputCost;

        await storage.set({ usageStats: currentStats });

        _updateUsageUI(currentStats);

        log('Usage stats updated', 'Settings', 'info', currentStats);
      } catch (error) {
        log('Failed to update usage stats', 'Settings', 'error', { error: error.message });
      }
    }
  };

  function _setupEventListeners() {
    // Save button
    const saveBtn = document.getElementById('btn-save-settings');
    if (saveBtn) {
      saveBtn.addEventListener('click', async () => {
        // FIXED: Matches HTML IDs
        const apiKey = document.getElementById('api-key-input')?.value;
        const model = document.getElementById('model-select')?.value;

        await _save({
          openaiApiKey: apiKey,
          openaiModel: model
        });

        _showStatus('success', 'Settings saved');

        // Phase 3: Check if API key changed
        await _checkApiKeyChange();

        // Re-initialize content generator if API key was added/changed
        if (apiKey && apiKey.trim().length > 0) {
          log('API key saved, re-initializing content generator...', 'Settings', 'info');

          if (typeof window.reinitializeContentGenerator === 'function') {
            const success = window.reinitializeContentGenerator();
            if (success) {
              _showStatus('success', 'Settings saved! AI generation is now ready.');
              log('Content generator re-initialized successfully', 'Settings', 'info');
            } else {
              _showStatus('warning', 'Settings saved, but content generator initialization failed. Try reloading the extension.');
              log('Content generator re-initialization failed', 'Settings', 'warn');
            }
          } else {
            log('reinitializeContentGenerator not found on window object', 'Settings', 'warn');
          }
        } else {
          log('No API key provided, skipping content generator re-initialization', 'Settings', 'info');
        }
      });
    }

    // Test API button
    const testBtn = document.getElementById('btn-test-api');
    if (testBtn) {
      testBtn.addEventListener('click', async () => {
        // FIXED: Matches HTML ID
        const apiKey = document.getElementById('api-key-input')?.value;

        if (!apiKey) {
          _showStatus('error', 'Please enter API key first');
          return;
        }

        _showStatus('loading', 'Testing API...');

        try {
          // Test API with a simple request
          const response = await fetch('https://api.openai.com/v1/models', {
            method: 'GET',
            headers: {
              'Authorization': `Bearer ${apiKey}`
            }
          });

          if (response.ok) {
            _showStatus('success', 'API key is valid');
          } else {
            _showStatus('error', 'API key is invalid');
          }
        } catch (error) {
          _showStatus('error', 'Failed to test API');
        }
      });
    }

    // Phase 3: Reload extension button
    const reloadBtn = document.getElementById('btn-reload-extension');
    if (reloadBtn) {
      reloadBtn.addEventListener('click', _handleReloadExtension);
    }
  }

  // ============================================================================
  // PHASE 3: API KEY CHANGE DETECTION
  // ============================================================================

  /**
   * Phase 3: Check if API key has changed and show warning
   */
  async function _checkApiKeyChange() {
    const currentKey = _getApiKeyFromInput();
    const savedKey = await _getStoredApiKey();

    if (savedKey && currentKey !== savedKey) {
      _showApiKeyWarning();
    } else {
      _hideApiKeyWarning();
    }
  }

  /**
   * Phase 3: Get current API key from input field
   * @returns {string} Current API key value
   */
  function _getApiKeyFromInput() {
    const input = document.getElementById('api-key-input');
    return input?.value?.trim() || '';
  }

  /**
   * Phase 3: Get stored API key from storage
   * @returns {Promise<string>} Stored API key
   */
  async function _getStoredApiKey() {
    if (!storage) return '';

    try {
      const data = await storage.get(STORAGE_KEY);
      return data[STORAGE_KEY]?.openaiApiKey || '';
    } catch (error) {
      log('Failed to get stored API key', 'Settings', 'warn', { error: error.message });
      return '';
    }
  }

  /**
   * Phase 3: Show warning when API key changes
   */
  function _showApiKeyWarning() {
    const warningEl = document.getElementById('api-key-warning');
    const reloadBtn = document.getElementById('btn-reload-extension');

    if (warningEl) {
      warningEl.style.display = 'block';
      warningEl.innerHTML = `
        <div class="warning-box">
          <span class="warning-icon">⚠️</span>
          <div class="warning-content">
            <strong>API Key Changed!</strong>
            <p>Please reload the extension to apply changes.</p>
          </div>
        </div>
      `;
    }

    if (reloadBtn) {
      reloadBtn.style.display = 'flex';
    }

    log('API key change warning shown', 'Settings', 'info');
  }

  /**
   * Phase 3: Hide API key warning
   */
  function _hideApiKeyWarning() {
    const warningEl = document.getElementById('api-key-warning');
    const reloadBtn = document.getElementById('btn-reload-extension');

    if (warningEl) {
      warningEl.style.display = 'none';
    }

    if (reloadBtn) {
      reloadBtn.style.display = 'none';
    }
  }

  /**
   * Phase 3: Handle extension reload
   */
  function _handleReloadExtension() {
    log('Reloading extension...', 'Settings', 'info');

    // Show reloading state
    const reloadBtn = document.getElementById('btn-reload-extension');
    if (reloadBtn) {
      reloadBtn.disabled = true;
      reloadBtn.innerHTML = '<span class="btn-icon">🔄</span><span class="btn-label">Reloading...</span>';
    }

    // Reload extension
    if (typeof chrome !== 'undefined' && chrome.runtime) {
      chrome.runtime.reload();
      log('Extension reloaded', 'Settings', 'info');
    } else {
      _showStatus('error', 'Cannot reload: Chrome API not available');
    }
  }
}

// ============================================================================
// EXPORTS
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createSettingsManager };
}

if (typeof window !== 'undefined') {
  window.createSettingsManager = createSettingsManager;
}
