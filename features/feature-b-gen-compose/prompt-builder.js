/**
 * Prompt Builder
 * Builds image and video prompts from generated content
 * Functional style - Factory function
 *
 * @author Claude (Oracle Framework)
 * @date 2025-12-28
 */

// ============================================================================
// CONSTANTS - Prompt Templates
// ============================================================================

/**
 * Image Prompt Template
 * For generating static frames with character + product + text overlay
 */
const IMAGE_PROMPT = `Realistic photo, UGC style, natural lighting. The provided character is featured in a completely randomized, high-quality lifestyle environment suitable for the reference product's usage. The background context should be dynamic and varied, not fixed to any specific room type like a kitchen, and determined solely by the nature of the product itself. The background is blurred to keep focus on the subject. The character is positioned slightly lower in the frame to leave empty space at the top for text header. The character is holding or presenting the reference product in an engaging, enthusiastic manner suitable to the product's size and weight.

High quality, 4k, sharp focus on the product.

Add a professional graphic design text overlay positioned strictly at the top center of the frame (Header/Banner style):
The H1 headline [H1_PLACEHOLDER]
and H2 subtitle [H2_PLACEHOLDER]

Background style hint: [BACKGROUND_PLACEHOLDER]`;

/**
 * Image Prompt Template (No Text)
 * For generating frames without text overlay
 */
const IMAGE_PROMPT_NO_TEXT = `Realistic photo, UGC style, natural lighting. The provided character is featured in a completely randomized, high-quality lifestyle environment suitable for the reference product's usage. The background context should be dynamic and varied, not fixed to any specific room type like a kitchen, and determined solely by the nature of the product itself. The background is blurred to keep focus on the subject. The character is positioned slightly lower in the frame to leave empty space at the top for text header. The character is holding or presenting the reference product in an engaging, enthusiastic manner suitable to the product's size and weight.

High quality, 4k, sharp focus on the product.

⚠️ CRITICAL: DO NOT ADD ANY TEXT, WORDS, LETTERS, OR TYPOGRAPHY TO THE IMAGE.
⚠️ CRITICAL: NO HEADLINE, NO SUBTITLE, NO WATERMARKS.
⚠️ CRITICAL: KEEP THE TOP AREA OF THE FRAME CLEAN AND EMPTY FOR LATER TEXT OVERLAY.`;

/**
 * Video Prompt Template
 * For converting static frames to talking videos with speech
 */
const VIDEO_PROMPT = {
  step: 2,
  action: "Frame_to_Video",
  tool: "VEO 3.1",
  prompt_text: "The character is talking excitedly to the camera, creating a vlog-style review. The character uses both hands to lift the heavy reference product slightly to emphasize its massive weight and size. Natural movement. Keep the camera relatively stable to ensure the text header at the top remains visible and readable.",
  dialogue_script: "[SPEECH_PLACEHOLDER]",
  technical_settings: {
    seed: 4294967295,
    consistency_mode: "strict_character_lock",
    camera_movement: "static_with_handheld_shake",
    negative_prompt: "text distortions, morphing text, subtitles, captions, watermarks, logos, graphical elements, blurry text, UI elements",
    audio_mode: "speech_only",
    audio_negative_prompt: "music, background music, instrumental, ambient noise, sound effects, melody"
  }
};

/**
 * Create prompt builder
 * @param {Object} dependencies - Injected dependencies
 * @returns {Object} Prompt builder API
 */
function createPromptBuilder(dependencies = {}) {
  const {
    logger = console
  } = dependencies;

  // ============================================================================
  // PRIVATE FUNCTIONS
  // ============================================================================

  function _generateBackgroundHint(product) {
    const hints = {
      clothing: 'fashionable street backdrop, boutique interior, or stylish urban setting with good lighting',
      food: 'cozy cafe, restaurant setting, or kitchen counter with warm lighting',
      electronics: 'modern tech environment, clean workspace, or minimalist desk setup with good lighting',
      beauty: 'elegant vanity, bathroom setting, or bright makeup area with soft lighting',
      home: 'cozy living room, bedroom, or home interior with natural lighting',
      accessories: 'lifestyle setting matching the product use case, clean background',
      sports: 'gym, sports field, or active lifestyle setting',
      default: 'modern lifestyle setting with clean, aesthetic background'
    };

    const name = product.name.toLowerCase();

    // Category detection with Thai keywords
    if (_matchesKeywords(name, [
      'เสื้อ', 'กางเกง', 'dress', 'shirt', 'pants', 'jeans', 'กางเกงยีนส์',
      'hoodie', 'jacket', 'เสื้อยืด', 'ยีนส์', 'สเวตเตอร์'
    ])) {
      return hints.clothing;
    }

    if (_matchesKeywords(name, [
      'อาหาร', 'ขนม', 'snack', 'food', 'ขนมหวาน', 'ขนมปัง',
      'อบเชย', 'waffle'
    ])) {
      return hints.food;
    }

    if (_matchesKeywords(name, [
      'โทรศัพท์', 'หูฟัง', 'phone', 'headphone', 'speaker', 'earbuds',
      'แอร์พอด', 'airpod', 'ชาร์จ'
    ])) {
      return hints.electronics;
    }

    if (_matchesKeywords(name, [
      'ครีม', 'ลิป', 'cream', 'lipstick', 'makeup', 'แป้ง',
      'โลชั่น', 'lotion', 'เซรัม'
    ])) {
      return hints.beauty;
    }

    if (_matchesKeywords(name, [
      'หมอน', 'ผ้าปูที่นอน', 'pillow', 'blanket', 'towel',
      'ผ้าเช็ด', 'ม่าน', 'ผ้ากันเปื้อน'
    ])) {
      return hints.home;
    }

    if (_matchesKeywords(name, [
      'รองเท้า', 'กระเป๋า', 'แว่น', 'watch', 'bag', 'กระเป๋า',
      'สร้อย', 'แหวน'
    ])) {
      return hints.accessories;
    }

    if (_matchesKeywords(name, [
      'รองเท้า', 'รองเท้าฟุตบอล', 'shoes', 'ball', 'กีฬา'
    ])) {
      return hints.sports;
    }

    return hints.default;
  }

  function _matchesKeywords(text, keywords) {
    return keywords.some(keyword => text.toLowerCase().includes(keyword.toLowerCase()));
  }

  function _escapeSpeech(speech) {
    // Escape backslashes and quotes for JSON
    return speech
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"');
  }

  // ============================================================================
  // PUBLIC API
  // ============================================================================

  return {
    /**
     * Build complete image prompt
     * @param {object} content - Generated content (h1, h2, etc.)
     * @param {object} product - Product object
     * @param {boolean} includeText - Whether to include text overlay (default: true)
     * @returns {string} Complete image prompt
     */
    buildImagePrompt(content, product, includeText = true) {
      const background = _generateBackgroundHint(product);

      const template = includeText ? IMAGE_PROMPT : IMAGE_PROMPT_NO_TEXT;

      if (includeText) {
        const prompt = template
          .replace('[H1_PLACEHOLDER]', content.h1)
          .replace('[H2_PLACEHOLDER]', content.h2)
          .replace('[BACKGROUND_PLACEHOLDER]', background);

        logger.debug('Image prompt built (with text)', {
          productId: product.id,
          h1: content.h1,
          h2: content.h2
        });

        return prompt;
      } else {
        logger.debug('Image prompt built (no text)', {
          productId: product.id
        });

        return template.replace('[BACKGROUND_PLACEHOLDER]', background);
      }
    },

    /**
     * Build complete video prompt
     * @param {object} content - Generated content
     * @returns {string} Complete video prompt (JSON string)
     */
    buildVideoPrompt(content) {
      const prompt = JSON.stringify(VIDEO_PROMPT);
      const result = prompt.replace('[SPEECH_PLACEHOLDER]', _escapeSpeech(content.speech));

      logger.debug('Video prompt built', {
        speechLength: content.speech.length
      });

      return result;
    },

    /**
     * Generate background hint based on product
     * @param {object} product - Product object
     * @returns {string} Background hint
     */
    generateBackgroundHint(product) {
      return _generateBackgroundHint(product);
    },

    /**
     * Build all prompts for a product
     * @param {object} content - Generated content
     * @param {object} product - Product object
     * @param {boolean} includeText - Whether to include text in image prompt
     * @returns {object} { imagePrompt, videoPrompt }
     */
    buildAllPrompts(content, product, includeText = true) {
      return {
        imagePrompt: this.buildImagePrompt(content, product, includeText),
        videoPrompt: this.buildVideoPrompt(content)
      };
    }
  };
}

// ============================================================================
// EXPORTS
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    createPromptBuilder,
    IMAGE_PROMPT,
    IMAGE_PROMPT_NO_TEXT,
    VIDEO_PROMPT
  };
}

if (typeof window !== 'undefined') {
  window.createPromptBuilder = createPromptBuilder;
  window.IMAGE_PROMPT = IMAGE_PROMPT;
  window.IMAGE_PROMPT_NO_TEXT = IMAGE_PROMPT_NO_TEXT;
  window.VIDEO_PROMPT = VIDEO_PROMPT;
}
