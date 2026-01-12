/**
 * Content Generator
 * Generates TikTok Shop content using OpenAI API
 * Functional style - Factory function
 *
 * @author Claude (Oracle Framework)
 * @date 2025-12-28
 */

// ============================================================================
// CONSTANTS - System Prompt
// ============================================================================

/**
 * Content System Prompt
 * Instructs AI on how to generate TikTok Shop content
 */
const CONTENT_SYSTEM_PROMPT = `คุณเป็นผู้เชี่ยวชาญด้านการสร้างเนื้อหา TikTok Shop สำหรับขายสินค้า

คุณจะได้รับข้อมูลสินค้า และต้องสร้างเนื้อหา 5 ส่วน:

1. **H1** - คำโดดเด่นสั้นๆ (3-8 ตัวอักษร)
   - ต้องดึงดูด น่าสนใจ
   - ใช้ภาษาพูด ไม่เป็นทางการ
   - ตัวอย่าง: "ของมันต้องมี", "ห้ามพลาด", "ราคาเบาๆ"

2. **H2** - ชื่อสินค้า + จุดเด่น (10-20 ตัวอักษร)
   - ชื่อสินค้าหลัก
   - เพิ่มจุดเด่น 1-2 อย่าง
   - ตัวอย่าง: "T-Shirt Red ผ้านุ่ม", "กางเกงยีนส์ขากระชับ"

3. **Caption** - คำอธิบายสำหรับ TikTok (50-100 ตัวอักษร)
   - เขียนเป็นภาษาไทย
   - ใส่ emoji 2-4 ตัว
   - ใส่ hashtag 2-3 ตัว
   - ขายประกอบกับสินค้า

4. **Speech** - คำพูดสำหรับวิดีโอ (~8 วินาที ประมาณ 20-30 คำ)
   - เขียนเป็นภาษาพูด
   - ดัง กระตือรือร้น น่าสนใจ
   - ใช้คำที่ใช้ในชีวิตจริง
   - ไม่ยาวเกินไป (คนรีบดู)

5. **CTA** - Call to Action (ไม่เกิน 30 ตัวอักษร)
   - สั้น กระชับ ดูดีด
   - ตัวอย่าง: "คลิกเลย", "กดเลย", "รีบด่วน", "สั่งเลย"

IMPORTANT:
- ตอบเป็น JSON เท่านั้น
- ใช้ key names: h1, h2, caption, speech, cta
- ไม่ต้อง escape ภาษาไทย
- ค่าทั้งหมดต้องเป็น string`;

/**
 * Create content generator
 * @param {Object} dependencies - Injected dependencies
 * @returns {Object} Content generator API
 */
function createContentGenerator(dependencies = {}) {
  const {
    openaiClient,
    settingsManager,
    logger = console
  } = dependencies;

  // ============================================================================
  // PRIVATE FUNCTIONS
  // ============================================================================

  function _buildProductPrompt(product) {
    return `
Product Information:
- Name: ${product.name}
- Price: ฿${product.price}
- Stock: ${product.stock}
- Code: ${product.code}
- Highlights: ${product.highlights || 'N/A'}

Please generate engaging TikTok Shop content for this product.
`.trim();
  }

  function _validateContent(content) {
    const required = ['h1', 'h2', 'caption', 'speech', 'cta'];

    for (const field of required) {
      if (!content[field] || typeof content[field] !== 'string') {
        throw new Error(`Invalid content: missing or invalid field '${field}'`);
      }
    }

    // Length validations (warnings only)
    if (content.h1.length > 30) {
      logger.warn('H1 is longer than expected', { length: content.h1.length });
    }

    if (content.h2.length > 50) {
      logger.warn('H2 is longer than expected', { length: content.h2.length });
    }

    if (content.speech.length > 300) {
      logger.warn('Speech is longer than expected', { length: content.speech.length });
    }

    if (content.cta.length > 50) {
      logger.warn('CTA is longer than expected', { length: content.cta.length });
    }
  }

  // ============================================================================
  // PUBLIC API
  // ============================================================================

  return {
    /**
     * Generate content for a single product
     * @param {object} product - Product object
     * @param {Function} progressCallback - Optional progress callback
     * @returns {Promise<object>} Generated content { h1, h2, caption, speech, cta }
     */
    async generateForProduct(product, progressCallback) {
      if (!openaiClient) {
        throw new Error('OpenAI client not provided. Pass it during creation.');
      }

      logger.info('Generating content for product', { productId: product.id });

      const systemPrompt = CONTENT_SYSTEM_PROMPT;
      const userMessage = _buildProductPrompt(product);

      try {
        const result = await openaiClient.chatCompletion(systemPrompt, userMessage, {
          temperature: 0.7,
          jsonResponse: true
        });

        // Parse JSON response
        let content;
        try {
          content = JSON.parse(result.content);
        } catch (parseError) {
          logger.error('Failed to parse AI response as JSON', {
            response: result.content
          });
          throw new Error('Invalid JSON response from AI');
        }

        // Validate response
        _validateContent(content);

        // Update usage stats
        if (settingsManager && settingsManager.updateUsage) {
          await settingsManager.updateUsage(result.usage);
        }

        logger.info('Content generated successfully', {
          productId: product.id,
          tokens: result.usage.total_tokens
        });

        if (progressCallback) {
          progressCallback(product.id, result.usage.total_tokens);
        }

        return {
          h1: content.h1,
          h2: content.h2,
          caption: content.caption,
          speech: content.speech,
          cta: content.cta
        };

      } catch (error) {
        logger.error('Failed to generate content', {
          productId: product.id,
          error: error.message
        });
        throw error;
      }
    },

    /**
     * Generate content for multiple products (one at a time)
     * @param {Array} products - Product objects
     * @param {Function} progressCallback - Progress callback
     * @returns {Promise<Map>} Product ID -> Content mapping
     */
    async generateForProducts(products, progressCallback) {
      const results = new Map();
      const total = products.length;

      for (let i = 0; i < products.length; i++) {
        const product = products[i];

        try {
          // Progress update before generation
          if (progressCallback) {
            progressCallback({
              current: i + 1,
              total: total,
              productId: product.id,
              productName: product.name,
              status: 'generating'
            });
          }

          const content = await this.generateForProduct(product, (pid, tokens) => {
            // Progress update during generation
            if (progressCallback) {
              progressCallback({
                current: i + 1,
                total: total,
                productId: product.id,
                productName: product.name,
                tokens: tokens,
                status: 'done'
              });
            }
          });

          results.set(product.id, content);

        } catch (error) {
          logger.error('Failed to generate for product, skipping', {
            productId: product.id,
            error: error.message
          });

          // Mark as failed but continue with next product
          if (progressCallback) {
            progressCallback({
              current: i + 1,
              total: total,
              productId: product.id,
              productName: product.name,
              status: 'error',
              error: error.message
            });
          }
        }
      }

      return results;
    }
  };
}

// ============================================================================
// EXPORTS
// ============================================================================

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    createContentGenerator,
    CONTENT_SYSTEM_PROMPT
  };
}

if (typeof window !== 'undefined') {
  window.createContentGenerator = createContentGenerator;
  window.CONTENT_SYSTEM_PROMPT = CONTENT_SYSTEM_PROMPT;
}
