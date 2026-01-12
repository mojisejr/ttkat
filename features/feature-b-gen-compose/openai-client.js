/**
 * OpenAI API Client
 * Handles all OpenAI API interactions with retry logic and error handling
 * Functional style - Factory function
 *
 * @author Claude (Oracle Framework)
 * @date 2025-12-28
 */

/**
 * Create OpenAI client
 * @param {Object} config - Configuration
 * @returns {Object} OpenAI client API
 */
function createOpenAIClient(config = {}) {
  const {
    apiKey,
    model = 'gpt-4o-mini',
    logger = console,
    baseUrl = 'https://api.openai.com/v1'
  } = config;

  // ============================================================================
  // PRIVATE FUNCTIONS
  // ============================================================================

  function _delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  async function _chatCompletion(systemPrompt, userMessage, options = {}) {
    const {
      temperature = 0.7,
      maxTokens = 500,
      jsonResponse = true
    } = options;

    const requestBody = {
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage }
      ],
      temperature
    };

    if (jsonResponse) {
      requestBody.response_format = { type: 'json_object' };
    }

    // Retry logic with exponential backoff
    let lastError;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        logger.debug(`OpenAI API call (attempt ${attempt})`);

        const response = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
          },
          body: JSON.stringify(requestBody)
        });

        if (!response.ok) {
          const error = await response.json().catch(() => ({}));
          const errorMessage = error.error?.message || `HTTP ${response.status}`;

          // Rate limit - wait and retry
          if (response.status === 429) {
            const waitTime = Math.pow(2, attempt) * 1000; // 2s, 4s, 8s
            logger.warn(`Rate limited. Waiting ${waitTime}ms...`, { attempt });
            await _delay(waitTime);
            continue;
          }

          throw new Error(`OpenAI API Error (${response.status}): ${errorMessage}`);
        }

        const data = await response.json();

        return {
          content: data.choices[0].message.content,
          usage: data.usage,
          model: data.model
        };

      } catch (error) {
        lastError = error;
        logger.error(`OpenAI API attempt ${attempt} failed`, { error: error.message });

        // If not the last attempt, retry with backoff
        if (attempt < 3) {
          const waitTime = attempt * 1000;
          logger.info(`Retrying in ${waitTime}ms...`);
          await _delay(waitTime);
        }
      }
    }

    // All retries failed
    throw new Error(`OpenAI API failed after 3 attempts: ${lastError.message}`);
  }

  // ============================================================================
  // PUBLIC API
  // ============================================================================

  return {
    /**
     * Generate chat completion
     * @param {string} systemPrompt - System prompt
     * @param {string} userMessage - User message
     * @param {object} options - Additional options
     * @returns {Promise<object>} Parsed response with content and usage
     */
    async chatCompletion(systemPrompt, userMessage, options = {}) {
      if (!apiKey) {
        throw new Error('API key is required. Set it during creation or via updateApiKey().');
      }

      return await _chatCompletion(systemPrompt, userMessage, options);
    },

    /**
     * Test API key validity
     * @returns {Promise<boolean>} True if valid
     */
    async testConnection() {
      if (!apiKey) {
        logger.error('No API key set');
        return false;
      }

      try {
        const response = await fetch(`${baseUrl}/models`, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${apiKey}`
          }
        });

        if (response.ok) {
          logger.info('API key validation successful');
          return true;
        } else {
          const error = await response.json().catch(() => ({}));
          logger.error('API key validation failed', { error: error.error?.message });
          return false;
        }
      } catch (error) {
        logger.error('Connection test failed', { error: error.message });
        return false;
      }
    },

    /**
     * Update API key
     * @param {string} newApiKey - New API key
     */
    updateApiKey(newApiKey) {
      // Update the config (note: this is closure-based, so we need to handle it)
      // In factory pattern, we'd typically return a new instance
      // But for this case, we'll allow mutable apiKey
      config.apiKey = newApiKey;
      logger.info('API key updated');
    },

    /**
     * Update model
     * @param {string} newModel - New model name
     */
    updateModel(newModel) {
      config.model = newModel;
      logger.info('Model updated', { model: newModel });
    },

    /**
     * Get current configuration
     * @returns {Object} Current config (with masked API key)
     */
    getConfig() {
      return {
        apiKey: apiKey ? '***' + apiKey.slice(-4) : '',
        model,
        baseUrl
      };
    }
  };
}

// ============================================================================
// EXPORTS
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { createOpenAIClient };
}

if (typeof window !== 'undefined') {
  window.createOpenAIClient = createOpenAIClient;
}
