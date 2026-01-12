/**
 * UI: Side Panel - Character Upload Component
 *
 * Character image upload with drag & drop
 * Functional style - Factory function
 *
 * @author Claude (Oracle Framework)
 * @date 2025-12-28
 */

/**
 * Create character upload component
 * @param {Object} dependencies - Injected dependencies
 * @returns {Object} Character upload API
 */
function createCharacterUpload(dependencies = {}) {
  const {
    logger = (typeof createLogger !== 'undefined')
      ? createLogger('CharacterUpload')
      : console,
    storage = (typeof createStorage !== 'undefined')
      ? createStorage('CharacterUpload', { logger })
      : null
  } = dependencies;

  // Private state
  let currentCharacter = null;

  // ============================================================================
  // PRIVATE FUNCTIONS
  // ============================================================================

  async function _handleFile(file) {
    logger.info('Character file selected', {
      filename: file.name,
      size: file.size,
      type: file.type
    });

    // Validate file type
    if (!file.type.startsWith('image/')) {
      _showStatus('error', 'Please select an image file');
      return null;
    }

    // Validate file size (max 5MB)
    const maxSize = 5 * 1024 * 1024;
    if (file.size > maxSize) {
      _showStatus('error', 'Image too large (max 5MB)');
      return null;
    }

    try {
      // Read file as base64
      const dataUrl = await _readFileAsBase64(file);

      currentCharacter = {
        dataUrl,
        filename: file.name,
        size: file.size,
        uploadedAt: new Date().toISOString()
      };

      _showPreview(dataUrl, file.name);
      _showStatus('success', `Character uploaded: ${file.name}`);

      // Save to storage if available
      if (storage) {
        await storage.set({ globalCharacter: currentCharacter });
        logger.info('Character cached', { filename: file.name });
      }

      logger.info('Character uploaded successfully', {
        filename: file.name,
        size: file.size
      });

      // Notify listeners
      if (_onUpload) {
        _onUpload(currentCharacter);
      }

      return currentCharacter;
    } catch (error) {
      logger.error('Failed to read character file', { error: error.message });
      _showStatus('error', 'Failed to upload image');
      return null;
    }
  }

  function _readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = () => reject(new Error('FileReader error'));
      reader.readAsDataURL(file);
    });
  }

  function _showPreview(dataUrl, filename) {
    const uploadZone = document.getElementById('character-upload-zone');
    const preview = document.getElementById('character-preview');
    const previewImg = document.getElementById('character-preview-img');
    const filenameEl = document.getElementById('character-filename');

    if (previewImg) previewImg.src = dataUrl;
    if (filenameEl) filenameEl.textContent = filename;

    if (uploadZone) uploadZone.style.display = 'none';
    if (preview) preview.style.display = 'block';
  }

  function _showStatus(type, message) {
    // Dispatch custom event for status updates
    window.dispatchEvent(new CustomEvent('character:status', {
      detail: { type, message }
    }));
  }

  function _clear() {
    logger.info('Clearing character');
    currentCharacter = null;

    const uploadZone = document.getElementById('character-upload-zone');
    const preview = document.getElementById('character-preview');
    const fileInput = document.getElementById('character-file-input');

    if (fileInput) fileInput.value = '';
    if (preview) preview.style.display = 'none';
    if (uploadZone) uploadZone.style.display = 'block';

    _showStatus('idle', 'Character removed');

    // Clear from storage
    if (storage) {
      storage.set({ globalCharacter: null });
    }

    // Notify listeners
    if (_onClear) {
      _onClear();
    }
  }

  // Callback storage
  let _onUpload = null;
  let _onClear = null;

  // ============================================================================
  // PUBLIC API
  // ============================================================================

  return {
    /**
     * Initialize character upload handlers
     */
    init() {
      const uploadZone = document.getElementById('character-upload-zone');
      const fileInput = document.getElementById('character-file-input');
      const removeBtn = document.getElementById('btn-remove-character');
      const changeBtn = document.getElementById('btn-change-character');

      if (!uploadZone || !fileInput) {
        logger.warn('Character upload elements not found');
        return;
      }

      // Click to browse
      uploadZone.addEventListener('click', () => {
        fileInput.click();
      });

      // File selected
      fileInput.addEventListener('change', (e) => {
        if (e.target.files.length > 0) {
          _handleFile(e.target.files[0]);
        }
      });

      // Drag & Drop
      uploadZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        uploadZone.classList.add('drag-over');
      });

      uploadZone.addEventListener('dragleave', () => {
        uploadZone.classList.remove('drag-over');
      });

      uploadZone.addEventListener('drop', (e) => {
        e.preventDefault();
        uploadZone.classList.remove('drag-over');

        if (e.dataTransfer.files.length > 0) {
          _handleFile(e.dataTransfer.files[0]);
        }
      });

      // Remove character
      if (removeBtn) {
        removeBtn.addEventListener('click', () => {
          _clear();
        });
      }

      // Change character
      if (changeBtn) {
        changeBtn.addEventListener('click', () => {
          fileInput.click();
        });
      }

      logger.info('Character upload initialized');
    },

    /**
     * Get current character
     * @returns {Object|null} Current character
     */
    getCharacter() {
      return currentCharacter;
    },

    /**
     * Set character programmatically
     * @param {Object} character - Character object
     */
    setCharacter(character) {
      if (character && character.dataUrl) {
        currentCharacter = character;
        _showPreview(character.dataUrl, character.filename || 'Uploaded');
        logger.info('Character set programmatically', {
          filename: character.filename
        });
      }
    },

    /**
     * Clear character
     */
    clear() {
      _clear();
    },

    /**
     * Load character from storage
     */
    async loadFromStorage() {
      if (!storage) return;

      try {
        const data = await storage.get('globalCharacter');
        const character = data.globalCharacter;

        if (character) {
          currentCharacter = character;
          _showPreview(character.dataUrl, character.filename);
          logger.info('Character loaded from storage', {
            filename: character.filename
          });
        }
      } catch (error) {
        logger.error('Failed to load character from storage', {
          error: error.message
        });
      }
    },

    /**
     * Set upload callback
     * @param {Function} callback - Callback function
     */
    onUpload(callback) {
      _onUpload = callback;
    },

    /**
     * Set clear callback
     * @param {Function} callback - Callback function
     */
    onClear(callback) {
      _onClear = callback;
    }
  };
}

// ============================================================================
// EXPORTS
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createCharacterUpload };
}

if (typeof window !== 'undefined') {
  window.createCharacterUpload = createCharacterUpload;
}
