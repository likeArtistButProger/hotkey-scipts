// Background service worker
console.log('Domain Script Executor: Background service worker loaded');

// Listen for installation
chrome.runtime.onInstalled.addListener(() => {
  console.log('Domain Script Executor installed');
});

// Listen for messages from popup and content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'SCRIPTS_UPDATED') {
    // Notify all content scripts that scripts have been updated
    notifyContentScripts();
    sendResponse({ success: true });
  } else if (message.type === 'EXECUTE_SCRIPT_IN_PAGE') {
    // Execute script from content script (hotkey triggered)
    const tabId = sender.tab?.id;
    if (tabId) {
      executeScriptInPage(tabId, message.code)
        .then(() => sendResponse({ success: true }))
        .catch(error => {
          console.error('Domain Script Executor: Error executing script:', error);
          sendResponse({ success: false, error: error.message });
        });
    } else {
      sendResponse({ success: false, error: 'No tab ID' });
    }
  } else if (message.type === 'EXECUTE_SCRIPT') {
    // Execute script from popup (test button)
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.id) {
        executeScriptInPage(tabs[0].id, message.code)
          .then(() => sendResponse({ success: true }))
          .catch(error => {
            console.error('Domain Script Executor: Error executing test script:', error);
            sendResponse({ success: false, error: error.message });
          });
      } else {
        sendResponse({ success: false, error: 'No active tab' });
      }
    });
  }

  return true; // Keep message channel open for async response
});

// Execute script in page context using chrome.scripting API
async function executeScriptInPage(tabId, code) {
  try {
    // First, ensure the notification helper is available
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      world: 'MAIN',
      func: () => {
        // Define notification helper if not already defined
        if (!window.__dsExecutorNotify) {
          window.__dsExecutorNotify = function(message, duration = 2000) {
            const notification = document.createElement('div');
            notification.textContent = message;
            notification.style.cssText = `
              position: fixed;
              top: 20px;
              right: 20px;
              background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
              color: white;
              padding: 12px 20px;
              border-radius: 8px;
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
              font-size: 14px;
              font-weight: 500;
              box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
              z-index: 2147483647;
              animation: slideIn 0.3s ease-out;
            `;

            if (!document.getElementById('__dsExecutorNotifyStyle')) {
              const style = document.createElement('style');
              style.id = '__dsExecutorNotifyStyle';
              style.textContent = `
                @keyframes slideIn {
                  from { transform: translateX(100%); opacity: 0; }
                  to { transform: translateX(0); opacity: 1; }
                }
              `;
              document.head.appendChild(style);
            }

            document.body.appendChild(notification);

            setTimeout(() => {
              notification.remove();
            }, duration);
          };
        }
      }
    });

    // Execute the user's script in MAIN world (page context)
    // This uses chrome.scripting API which bypasses CSP when world: 'MAIN' is used
    const results = await chrome.scripting.executeScript({
      target: { tabId: tabId },
      world: 'MAIN', // Execute in page's JavaScript context, bypasses CSP
      func: function(scriptCode) {
        // Wrap in IIFE to avoid polluting global scope
        (function() {
          try {
            // Direct eval in page context - works with world: MAIN
            eval(scriptCode);
          } catch (error) {
            console.error('Domain Script Executor: Script execution error:', error);
            if (window.__dsExecutorNotify) {
              window.__dsExecutorNotify('Error: ' + error.message, 3000);
            }
            throw error;
          }
        })();
      },
      args: [code]
    });
    console.log('Domain Script Executor: Script executed successfully in page context');
  } catch (error) {
    console.error('Domain Script Executor: Failed to execute script:', error);
    throw error;
  }
}

// Notify all tabs to reload their scripts
async function notifyContentScripts() {
  const tabs = await chrome.tabs.query({});

  tabs.forEach(tab => {
    if (tab.id) {
      chrome.tabs.sendMessage(tab.id, { type: 'RELOAD_SCRIPTS' }).catch(() => {
        // Ignore errors for tabs that don't have content script
      });
    }
  });
}

// Handle tab updates to inject content script if needed
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url) {
    // Content script is automatically injected via manifest
    // This listener can be used for additional logic if needed
  }
});
