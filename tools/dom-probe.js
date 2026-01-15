(function() {
  console.log("🚀 Starting DOM Probe...");

  // Config
  const INTERACTIVE_TAGS = ['BUTTON', 'A', 'INPUT', 'TEXTAREA', 'SELECT', 'I'];
  const INTERACTIVE_ROLES = ['button', 'link', 'textbox', 'listbox', 'option', 'menuitem'];
  
  function getSelector(el) {
    if (el.id) return `#${el.id}`;
    let selector = el.tagName.toLowerCase();
    if (el.className && typeof el.className === 'string') {
      const classes = el.className.split(' ').filter(c => c.trim().length > 0 && !c.includes('hover') && !c.includes('active')).join('.');
      if (classes) selector += `.${classes}`;
    }
    return selector;
  }

  function isVisible(el) {
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0' && el.offsetWidth > 0 && el.offsetHeight > 0;
  }

  function getReactProps(el) {
    const keys = Object.keys(el);
    const reactKey = keys.find(key => key.startsWith('__reactProps') || key.startsWith('__reactFiber'));
    if (!reactKey) return null;
    return reactKey;
  }

  const results = [];
  const allElements = document.querySelectorAll('*');

  allElements.forEach(el => {
    // Filter for basic interactive traits
    const isInteractiveTag = INTERACTIVE_TAGS.includes(el.tagName);
    const role = el.getAttribute('role');
    const isInteractiveRole = role && INTERACTIVE_ROLES.includes(role);
    const hasGoogleIconCipher = el.tagName === 'I' && el.classList.contains('google-symbols');
    
    // Looser filter for container-like things that might be buttons
    const isPotentialButton = el.className && typeof el.className === 'string' && (el.className.includes('btn') || el.className.includes('button'));

    if (!isInteractiveTag && !isInteractiveRole && !hasGoogleIconCipher && !isPotentialButton) return;
    if (!isVisible(el)) return;

    const rect = el.getBoundingClientRect();
    
    // Capture hierarchy for context
    const parents = [];
    let parent = el.parentElement;
    for(let i=0; i<3; i++) {
        if(parent) {
            parents.push(getSelector(parent));
            parent = parent.parentElement;
        }
    }

    results.push({
      tag: el.tagName,
      id: el.id,
      classes: el.className,
      text: el.innerText ? el.innerText.replace(/\s+/g, ' ').trim().substring(0, 50) : '',
      iconText: (el.tagName === 'I') ? el.textContent : null,
      role: role,
      ariaLabel: el.getAttribute('aria-label'),
      title: el.getAttribute('title'),
      placeholder: el.getAttribute('placeholder'),
      rect: {
        top: Math.round(rect.top),
        left: Math.round(rect.left),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      },
      hasReact: !!getReactProps(el),
      context: parents.join(' > '),
      // Special flag for our problematic "Tune" button
      isTuneCandidate: el.innerText.includes('Tune') || el.textContent === 'tune' || (el.getAttribute('aria-label') || '').includes('Settings')
    });
  });

  // Sort by Y position (top to bottom)
  results.sort((a, b) => a.rect.top - b.rect.top);

  console.table(results);
  console.log("📋 JSON Output (Copy below):");
  console.log(JSON.stringify(results, null, 2));
  
  return "Probe Complete. Copy the JSON above.";
})();
