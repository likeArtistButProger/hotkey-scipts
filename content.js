// Content script - runs on all pages
(function() {
  'use strict';

  let activeScripts = [];
  const currentDomain = window.location.hostname;

  console.log('Domain Script Executor: Content script loaded on', currentDomain);

  // Initialize
  init();

  async function init() {
    await loadActiveScripts();
    setupKeyboardListener();
    setupMessageListener();
  }

  // Load scripts for current domain
  async function loadActiveScripts() {
    try {
      const { scripts = [] } = await chrome.storage.local.get('scripts');
      activeScripts = scripts.filter(script => matchesDomain(currentDomain, script.domain));

      if (activeScripts.length > 0) {
        console.log(`Domain Script Executor: Loaded ${activeScripts.length} script(s) for ${currentDomain}`);
        activeScripts.forEach(script => {
          console.log(`  - ${script.name} (${script.hotkey})`);
        });
      }
    } catch (error) {
      console.error('Domain Script Executor: Error loading scripts:', error);
    }
  }

  // Setup keyboard event listener
  function setupKeyboardListener() {
    document.addEventListener('keydown', handleKeydown, true);
  }

  // Handle keydown events
  function handleKeydown(event) {
    // Don't trigger in input fields unless explicitly coded
    const tagName = event.target.tagName.toLowerCase();
    const isInput = ['input', 'textarea', 'select'].includes(tagName);
    const isEditable = event.target.isContentEditable;

    // Build hotkey string from event
    const hotkey = buildHotkeyString(event);

    // Find matching script
    const matchingScript = activeScripts.find(script => script.hotkey === hotkey);

    if (matchingScript) {
      // Check if we should prevent default based on context
      // Allow scripts to work in input fields if they want
      if (isInput || isEditable) {
        // Only execute if script explicitly allows it or uses modifier keys
        const hasModifier = event.ctrlKey || event.altKey || event.metaKey;
        if (!hasModifier) {
          return;
        }
      }

      event.preventDefault();
      event.stopPropagation();

      console.log(`Domain Script Executor: Executing script "${matchingScript.name}"`);
      executeScript(matchingScript.code);
    }
  }

  // Build hotkey string from keyboard event
  function buildHotkeyString(event) {
    const keys = [];

    if (event.ctrlKey) keys.push('Ctrl');
    if (event.altKey) keys.push('Alt');
    if (event.shiftKey) keys.push('Shift');
    if (event.metaKey) keys.push('Meta');

    const key = event.key;
    if (key && !['Control', 'Alt', 'Shift', 'Meta'].includes(key)) {
      keys.push(key.toUpperCase());
    }

    return keys.join('+');
  }

  // Execute script by sending message to background
  function executeScript(code) {
    try {
      // Send message to background script to execute in page context
      chrome.runtime.sendMessage({
        type: 'EXECUTE_SCRIPT_IN_PAGE',
        code: code
      }, (response) => {
        if (chrome.runtime.lastError) {
          console.error('Domain Script Executor: Error sending message:', chrome.runtime.lastError);
        } else if (response && response.success) {
          console.log('Domain Script Executor: Script executed successfully');
        }
      });
    } catch (error) {
      console.error('Domain Script Executor: Error executing script:', error);
    }
  }

  // Setup message listener
  function setupMessageListener() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === 'RELOAD_SCRIPTS') {
        console.log('Domain Script Executor: Reloading scripts');
        loadActiveScripts();
        sendResponse({ success: true });
      }
      // EXECUTE_SCRIPT is now handled by background.js
      return true;
    });
  }

  // Check if domain matches pattern
  function matchesDomain(hostname, pattern) {
    // Exact match
    if (hostname === pattern) return true;

    // Wildcard match (*.example.com)
    if (pattern.startsWith('*.')) {
      const domain = pattern.slice(2);
      return hostname === domain || hostname.endsWith('.' + domain);
    }

    // Subdomain match
    return hostname.endsWith('.' + pattern);
  }

})();
