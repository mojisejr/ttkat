/**
 * Feature C: Google Flow Automation - Human Behavior Simulation
 *
 * Purpose: Simulate human-like behavior to avoid bot detection
 * Technique: Triple Bot strategy - Pointer Events + Mouse Events + Keyboard
 *
 * Based on reverse engineering of Triple Bot extension (ψ/lab/triple-bot-reverse)
 *
 * Author: Claude (Oracle Framework)
 * Date: 2025-12-27
 * Updated: 2025-12-30 - Triple Bot compatibility (Pointer Events + Keyboard)
 * @update 2025-12-31: Use log() helper instead of logger to avoid duplicate declaration
 */

// Load core utilities (for content script environment)
if (typeof window !== 'undefined' && !window.sleep) {
  // Will be loaded via manifest.json before this script
  console.warn('[HumanBehavior] core/dom.js should be loaded before this script');
}

// Track current mouse position for natural movement
if (typeof window !== 'undefined') {
  window.mouseX = window.innerWidth / 2;
  window.mouseY = window.innerHeight / 2;
}

/**
 * Simulate human-like click with Triple Bot strategy:
 * - Random delay before action (200-800ms)
 * - Random offset from element center
 * - Mouse movement simulation (bezier curve)
 * - elementFromPoint() to find actual clickable element
 * - element.focus() for keyboard accessibility
 * - Pointer Events: pointerover, pointerenter, pointerdown, pointerup
 * - Mouse Events: mouseenter, mouseover, mousedown, mouseup, click
 * - Fallback 1: Native element.click()
 * - Fallback 2: Keyboard activation (Enter key)
 *
 * Based on Triple Bot reverse engineering (2025-12-30)
 *
 * @param {HTMLElement} element - Element to click
 * @param {Object} options - Configuration options
 * @returns {Promise<boolean>} True if click succeeded
 */
async function humanClick(element, options = {}) {
  const {
    minDelay = 200,
    maxDelay = 800,
    offsetPercent = 0.3  // 30% of element size
  } = options;

  // DEV LOG: Element details
  log('Starting human click', 'HumanBehavior', 'debug', {
    tagName: element.tagName,
    className: element.className,
    id: element.id,
    textContent: element.textContent?.substring(0, 50),
    visible: element.offsetParent !== null
  });

  // 1. Random delay (simulate "thinking" or "distracted")
  const delay = minDelay + Math.random() * (maxDelay - minDelay);
  log(`Thinking delay: ${delay.toFixed(0)}ms`, 'HumanBehavior', 'debug');
  await sleep(delay);

  // 2. Scroll element into view naturally
  element.scrollIntoView({ behavior: 'smooth', block: 'center' });
  log('Scrolling element into view', 'HumanBehavior', 'debug');
  await sleep(100 + Math.random() * 200);

  // 3. Get element position
  const rect = element.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  // 4. Random offset (humans don't click exact center)
  const offsetX = (Math.random() - 0.5) * rect.width * offsetPercent;
  const offsetY = (Math.random() - 0.5) * rect.height * offsetPercent;

  const targetX = centerX + offsetX;
  const targetY = centerY + offsetY;

  log(`Click position: (${targetX.toFixed(0)}, ${targetY.toFixed(0)})`, 'HumanBehavior', 'debug', {
    centerX: centerX.toFixed(0),
    centerY: centerY.toFixed(0),
    offsetX: offsetX.toFixed(2),
    offsetY: offsetY.toFixed(2)
  });

  // 5. Mouse movement simulation (bezier curve)
  await simulateMouseMove(targetX, targetY);

  // 6. Small random pause before actual click
  await sleep(50 + Math.random() * 100);

  // 7. 🔧 TRIPLE BOT TECHNIQUE: elementFromPoint
  // Find the actual element at the click position (handles overlays, shadows, etc.)
  const actualElement = document.elementFromPoint(targetX, targetY);

  if (!actualElement) {
    log('No element found at click position', 'HumanBehavior', 'error', { targetX, targetY });
    return false;
  }

  log('Actual element at click position', 'HumanBehavior', 'debug', {
    tagName: actualElement.tagName,
    className: actualElement.className,
    id: actualElement.id
  });

  // 8. Focus element (for keyboard accessibility)
  try {
    actualElement.focus();
    log('Element focused successfully', 'HumanBehavior', 'debug');
  } catch (e) {
    log('Focus failed (not focusable)', 'HumanBehavior', 'warn', { error: e.message });
  }

  await sleep(20 + Math.random() * 30);

  // 9. Dispatch Pointer Events (React/Vue use these)
  const pointerEventTypes = ['pointerover', 'pointerenter', 'pointerdown', 'pointerup'];

  for (const eventType of pointerEventTypes) {
    const pointerEvent = new PointerEvent(eventType, {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: targetX,
      clientY: targetY,
      screenX: targetX,
      screenY: targetY,
      button: 0,
      buttons: 1,
      pointerType: 'mouse',
      isPrimary: true
    });

    log(`Dispatching PointerEvent: ${eventType}`, 'HumanBehavior', 'debug');
    actualElement.dispatchEvent(pointerEvent);

    // Small delay between events
    if (eventType === 'pointerdown') {
      await sleep(30 + Math.random() * 50);
    } else {
      await sleep(10 + Math.random() * 15);
    }
  }

  // 10. Dispatch Mouse Events (compatibility layer)
  const eventTypes = ['mouseenter', 'mouseover', 'mousedown', 'mouseup', 'click'];
  let clickSuccess = false;

  for (let i = 0; i < eventTypes.length; i++) {
    const eventType = eventTypes[i];

    const event = new MouseEvent(eventType, {
      view: window,
      bubbles: true,
      cancelable: true,
      clientX: targetX,
      clientY: targetY,
      button: 0,   // Left click
      buttons: 1,  // Left button pressed
      detail: 1    // Single click
    });

    log(`Dispatching MouseEvent: ${eventType}`, 'HumanBehavior', 'debug');
    const result = actualElement.dispatchEvent(event);

    // Small delay between events (humans don't click instantly)
    if (eventType === 'mousedown') {
      await sleep(30 + Math.random() * 50);  // Press hold time
    } else if (eventType === 'mouseup') {
      await sleep(10 + Math.random() * 20);  // Release to click
    } else {
      await sleep(10 + Math.random() * 15);  // Between other events
    }

    if (eventType === 'click') {
      clickSuccess = result;
      log(`Click result: ${clickSuccess}`, 'HumanBehavior', 'info', {
        eventType,
        result,
        defaultPrevented: event.defaultPrevented
      });
    }
  }

  // 11. If still failed, try fallback strategies
  if (!clickSuccess) {
    log('Primary click failed, trying fallbacks', 'HumanBehavior', 'warn');

    // Fallback 1: Click on original element
    try {
      element.click();
      clickSuccess = true;
      log('Fallback: element.click() succeeded', 'HumanBehavior', 'info');
    } catch (e) {
      log('Fallback failed', 'HumanBehavior', 'error', { error: e.message });
    }
  }

  // 12. Keyboard fallback (Enter key) - for elements that activate via keyboard
  const isButton = actualElement.tagName === 'BUTTON' ||
                   actualElement.getAttribute('role') === 'button' ||
                   actualElement.tagName === 'A';

  if (!clickSuccess || isButton) {
    log('Trying keyboard fallback (Enter key)', 'HumanBehavior', 'debug');

    try {
      // keydown Enter
      const keyDownEvent = new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true
      });

      actualElement.dispatchEvent(keyDownEvent);
      await sleep(20 + Math.random() * 30);

      // keyup Enter
      const keyUpEvent = new KeyboardEvent('keyup', {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        bubbles: true,
        cancelable: true
      });

      actualElement.dispatchEvent(keyUpEvent);

      clickSuccess = true;
      log('Keyboard fallback succeeded', 'HumanBehavior', 'info');
    } catch (e) {
      log('Keyboard fallback failed', 'HumanBehavior', 'error', { error: e.message });
    }
  }

  // 13. Small pause after click (humans don't instantly do next action)
  log('Post-click pause', 'HumanBehavior', 'debug');
  await sleep(100 + Math.random() * 150);

  log('Human click completed', 'HumanBehavior', 'info', {
    success: clickSuccess,
    finalElement: actualElement.tagName
  });

  return clickSuccess;
}

/**
 * Simulate natural mouse movement using bezier curve
 * @param {number} targetX - Target X coordinate
 * @param {number} targetY - Target Y coordinate
 */
async function simulateMouseMove(targetX, targetY) {
  const startX = window.mouseX || window.innerWidth / 2;
  const startY = window.mouseY || window.innerHeight / 2;

  log(`Mouse movement: (${startX.toFixed(0)}, ${startY.toFixed(0)}) → (${targetX.toFixed(0)}, ${targetY.toFixed(0)})`, 'HumanBehavior', 'debug');

  // Control points for bezier curve (randomized for natural movement)
  const cp1X = startX + (targetX - startX) * 0.25 + (Math.random() - 0.5) * 50;
  const cp1Y = startY + (targetY - startY) * 0.25 + (Math.random() - 0.5) * 50;
  const cp2X = startX + (targetX - startX) * 0.75 + (Math.random() - 0.5) * 50;
  const cp2Y = startY + (targetY - startY) * 0.75 + (Math.random() - 0.5) * 50;

  const duration = 100 + Math.random() * 200; // 100-300ms
  const steps = 10 + Math.floor(Math.random() * 10);

  log(`Bezier curve: ${steps} steps, ${duration.toFixed(0)}ms duration`, 'HumanBehavior', 'debug');

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;

    // Cubic bezier formula for natural curve
    const x = Math.pow(1 - t, 3) * startX +
               3 * Math.pow(1 - t, 2) * t * cp1X +
               3 * (1 - t) * Math.pow(t, 2) * cp2X +
               Math.pow(t, 3) * targetX;

    const y = Math.pow(1 - t, 3) * startY +
               3 * Math.pow(1 - t, 2) * t * cp1Y +
               3 * (1 - t) * Math.pow(t, 2) * cp2Y +
               Math.pow(t, 3) * targetY;

    // Dispatch mousemove event
    const mouseMoveEvent = new MouseEvent('mousemove', {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: x,
      clientY: y
    });

    document.dispatchEvent(mouseMoveEvent);
    await sleep(duration / steps);
  }

  // Update current mouse position
  window.mouseX = targetX;
  window.mouseY = targetY;

  log('Mouse movement completed', 'HumanBehavior', 'debug');
}

/**
 * Simulate human-like typing with:
 * - Variable typing speed (50-150ms per character)
 * - Random pauses between words
 * - Occasional "mistakes" and backspace
 * - Natural focus behavior
 *
 * @param {HTMLElement} element - Input element to type into
 * @param {string} text - Text to type
 * @param {Object} options - Configuration options
 */
async function humanType(element, text, options = {}) {
  const {
    minSpeed = 50,
    maxSpeed = 150,
    wordPauseMin = 200,
    wordPauseMax = 500,
    mistakeChance = 0.03  // 3% chance of typo
  } = options;

  log('Starting human typing', 'HumanBehavior', 'info', {
    textLength: text.length,
    wordCount: text.split(' ').length,
    minSpeed,
    maxSpeed,
    mistakeChance
  });

  // Focus element
  element.focus();
  element.select();

  // Clear existing value
  element.value = '';

  log('Element focused and cleared', 'HumanBehavior', 'debug');

  // Random initial pause (user looks at keyboard or screen)
  const initialPause = 100 + Math.random() * 300;
  log(`Initial pause: ${initialPause.toFixed(0)}ms`, 'HumanBehavior', 'debug');
  await sleep(initialPause);

  // Split into words (by spaces)
  const words = text.split(' ');
  let mistakesMade = 0;

  for (let w = 0; w < words.length; w++) {
    const word = words[w];

    log(`Typing word ${w + 1}/${words.length}: "${word}"`, 'HumanBehavior', 'debug');

    // Type each character in the word
    for (let i = 0; i < word.length; i++) {
      // Check for mistake (typo)
      if (Math.random() < mistakeChance && i > 0) {
        // Type wrong character
        const wrongChars = 'asdfghjklzxcvbnm';
        element.value += wrongChars[Math.floor(Math.random() * wrongChars.length)];
        element.dispatchEvent(new Event('input', { bubbles: true }));

        mistakesMade++;
        log(`Typo made! (total: ${mistakesMade})`, 'HumanBehavior', 'debug');

        // Pause (notice mistake)
        await sleep(200 + Math.random() * 300);

        // Backspace
        element.value = element.value.slice(0, -1);
        element.dispatchEvent(new Event('input', { bubbles: true }));

        log('Corrected typo', 'HumanBehavior', 'debug');

        // Pause (correction)
        await sleep(150 + Math.random() * 200);
      }

      // Type correct character
      element.value += word[i];
      element.dispatchEvent(new Event('input', { bubbles: true }));

      // Variable typing speed
      const speed = minSpeed + Math.random() * (maxSpeed - minSpeed);
      await sleep(speed);
    }

    // Add space between words (except last word)
    if (w < words.length - 1) {
      element.value += ' ';
      element.dispatchEvent(new Event('input', { bubbles: true }));

      // Pause between words (thinking time)
      const wordPause = wordPauseMin + Math.random() * (wordPauseMax - wordPauseMin);
      log(`Word pause: ${wordPause.toFixed(0)}ms`, 'HumanBehavior', 'debug');
      await sleep(wordPause);
    }
  }

  // Final pause (review what was typed)
  const finalPause = 300 + Math.random() * 500;
  log(`Final review pause: ${finalPause.toFixed(0)}ms`, 'HumanBehavior', 'debug');
  await sleep(finalPause);

  log('Typing completed', 'HumanBehavior', 'info', {
    totalChars: text.length,
    mistakesMade
  });
}

/**
 * Simulate natural scrolling behavior
 * Random direction, distance, and speed
 */
async function randomScroll() {
  const direction = Math.random() > 0.5 ? 1 : -1;
  const distance = 50 + Math.random() * 200; // 50-250px
  const duration = 100 + Math.random() * 300; // 100-400ms

  const startY = window.scrollY;
  const targetY = Math.max(0, startY + (direction * distance));

  log(`Random scroll: ${startY.toFixed(0)} → ${targetY.toFixed(0)} (${direction > 0 ? 'down' : 'up'})`, 'HumanBehavior', 'debug');

  await smoothScrollTo(targetY, duration);
}

/**
 * Smooth scroll animation with easing
 * @param {number} targetY - Target scroll position
 * @param {number} duration - Animation duration in ms
 */
async function smoothScrollTo(targetY, duration) {
  const startY = window.scrollY;
  const distance = targetY - startY;
  const startTime = Date.now();

  return new Promise(resolve => {
    function animateScroll() {
      const currentTime = Date.now();
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);

      // Easing function (ease-out cubic)
      const eased = 1 - Math.pow(1 - progress, 3);

      window.scrollTo(0, startY + distance * eased);

      if (progress < 1) {
        requestAnimationFrame(animateScroll);
      } else {
        resolve();
      }
    }

    requestAnimationFrame(animateScroll);
  });
}

/**
 * Simulate random mouse movements (user "looking around")
 * @param {number} minMoves - Minimum number of moves
 * @param {number} maxMoves - Maximum number of moves
 */
async function randomMouseWander(minMoves = 2, maxMoves = 5) {
  const moves = Math.floor(minMoves + Math.random() * (maxMoves - minMoves));

  log(`Random mouse wander: ${moves} moves`, 'HumanBehavior', 'debug');

  for (let i = 0; i < moves; i++) {
    // Random target position
    const targetX = Math.random() * window.innerWidth;
    const targetY = Math.random() * window.innerHeight;

    log(`Wander ${i + 1}/${moves}: (${targetX.toFixed(0)}, ${targetY.toFixed(0)})`, 'HumanBehavior', 'debug');

    // Move to target
    await simulateMouseMove(targetX, targetY);

    // Pause (looking at that area)
    const pause = 200 + Math.random() * 500;
    await sleep(pause);
  }
}

/**
 * Hover over element before clicking (simulate "reading" or "aiming")
 * @param {HTMLElement} element - Element to hover
 * @param {number} minTime - Minimum hover time in ms
 * @param {number} maxTime - Maximum hover time in ms
 */
async function hoverBeforeClick(element, minTime = 200, maxTime = 500) {
  const rect = element.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;

  // Move mouse to element
  await simulateMouseMove(centerX, centerY);

  // Hover for random time
  const hoverTime = minTime + Math.random() * (maxTime - minTime);
  log(`Hovering for ${hoverTime.toFixed(0)}ms`, 'HumanBehavior', 'debug');
  await sleep(hoverTime);

  // Dispatch hover event
  const hoverEvent = new MouseEvent('mouseover', {
    bubbles: true,
    cancelable: true,
    view: window,
    clientX: centerX,
    clientY: centerY
  });

  element.dispatchEvent(hoverEvent);
}

/**
 * Simulate "thinking" or "decision-making" pause
 * @param {number} minTime - Minimum pause in ms
 * @param {number} maxTime - Maximum pause in ms
 */
function thinkingPause(minTime = 1000, maxTime = 3000) {
  const pauseTime = minTime + Math.random() * (maxTime - minTime);
  log(`Thinking pause: ${pauseTime.toFixed(0)}ms`, 'HumanBehavior', 'debug');
  return sleep(pauseTime);
}

/**
 * Check if automation should stop
 * Called before every action
 * @returns {Promise<boolean>}
 */
async function checkStop() {
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    return new Promise((resolve) => {
      chrome.storage.local.get(['stopFlowAutomation'], (result) => {
        resolve(result.stopFlowAutomation || false);
      });
    });
  }
  return false;
}

// ============================================================================
// FAST TYPING VIA CLIPBOARD (Phase 1 UX Improvement)
// ============================================================================

/**
 * Type text using clipboard paste (instant)
 * Fallback to fast typing if paste fails
 *
 * Purpose: Dramatically improve UX by using paste instead of slow typing
 * Trade-off: Slightly less "human-like" but much better UX (15-45s → <1s)
 *
 * @param {HTMLElement} element - Target textarea/input
 * @param {string} text - Text to paste
 * @returns {Promise<boolean>} True if successful
 */
async function humanTypePaste(element, text) {
  // Validate inputs (Robust)
  if (!element) {
    throw new Error('element is required');
  }
  if (typeof text !== 'string') {
    throw new Error('text must be a string');
  }
  if (text.length === 0) {
    log('Empty text, nothing to type', 'HumanBehavior', 'debug');
    return true;
  }

  log('Starting paste typing', 'HumanBehavior', 'info', {
    textLength: text.length,
    elementType: element.tagName
  });

  try {
    // Focus and select element (Explicit)
    element.focus();
    element.select();

    // Clear existing value
    element.value = '';

    // Method 1: Try ClipboardEvent with DataTransfer (true paste simulation)
    log('Trying ClipboardEvent paste', 'HumanBehavior', 'debug');

    try {
      // Create DataTransfer with text
      const dataTransfer = new DataTransfer();
      dataTransfer.setData('text/plain', text);

      // Create paste event
      const pasteEvent = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        dataType: 'text/plain',
        data: text
      });

      // Dispatch paste event
      element.dispatchEvent(pasteEvent);

      // Check if value was pasted
      await sleep(50);

      if (element.value === text || element.value.includes(text)) {
        log('Paste successful via ClipboardEvent', 'HumanBehavior', 'info');
        return true;
      }

      log('ClipboardEvent did not set value, trying execCommand', 'HumanBehavior', 'warn');

    } catch (clipboardError) {
      log('ClipboardEvent failed, trying execCommand', 'HumanBehavior', 'warn', {
        error: clipboardError.message
      });
    }

    // Method 2: Write to clipboard + execCommand (legacy but still works)
    log('Trying clipboard + execCommand paste', 'HumanBehavior', 'debug');

    await navigator.clipboard.writeText(text);
    await sleep(50);

    const execSuccess = document.execCommand('paste');

    if (execSuccess && element.value) {
      log('Paste successful via execCommand', 'HumanBehavior', 'info');
      return true;
    }

    // Method 3: Direct value assignment (last resort, still instant)
    log('execCommand failed, using direct value assignment', 'HumanBehavior', 'warn');
    element.value = text;

    // Trigger input event (for React/frameworks)
    const inputEvent = new Event('input', { bubbles: true, cancelable: true });
    element.dispatchEvent(inputEvent);

    // Trigger change event
    const changeEvent = new Event('change', { bubbles: true, cancelable: true });
    element.dispatchEvent(changeEvent);

    log('Direct assignment successful', 'HumanBehavior', 'info');
    return true;

  } catch (error) {
    log('Paste failed, using fast typing fallback', 'HumanBehavior', 'error', {
      error: error.message
    });

    // Fallback: Fast character typing (20-30ms per char)
    return _humanTypeFallback(element, text);
  }
}

/**
 * Fallback: Fast typing when paste fails
 *
 * @param {HTMLElement} element - Target element
 * @param {string} text - Text to type
 * @returns {Promise<boolean>} True if successful
 * @private
 */
async function _humanTypeFallback(element, text) {
  const minSpeed = 20;
  const maxSpeed = 30;

  log('Starting fast typing fallback', 'HumanBehavior', 'debug', {
    textLength: text.length,
    speedRange: `${minSpeed}-${maxSpeed}ms`
  });

  element.focus();
  element.select();
  element.value = '';

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    // Type character
    element.value += char;

    // Random delay (fast but not instant)
    const delay = minSpeed + Math.random() * (maxSpeed - minSpeed);
    await sleep(delay);

    // Trigger input event
    const inputEvent = new Event('input', { bubbles: true });
    element.dispatchEvent(inputEvent);
  }

  log('Fast typing fallback complete', 'HumanBehavior', 'info');
  return true;
}

// ============================================================================
// EXPORTS
// ============================================================================

// ES6 module export
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    sleep,
    humanClick,
    humanType,
    humanTypePaste,
    randomScroll,
    smoothScrollTo,
    randomMouseWander,
    hoverBeforeClick,
    thinkingPause,
    checkStop
  };
}

// Browser / content script globals (for manifest.json loading)
if (typeof window !== 'undefined') {
  window.sleep = window.sleep || sleep;
  window.humanClick = humanClick;
  window.humanType = humanType;
  window.humanTypePaste = humanTypePaste;
  window.randomScroll = randomScroll;
  window.smoothScrollTo = smoothScrollTo;
  window.randomMouseWander = randomMouseWander;
  window.hoverBeforeClick = hoverBeforeClick;
  window.thinkingPause = thinkingPause;
  window.checkStop = checkStop;
}
