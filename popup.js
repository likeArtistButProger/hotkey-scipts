// Popup script
let currentDomain = '';
let editingScriptId = null;

// Initialize popup
document.addEventListener('DOMContentLoaded', async () => {
  await loadCurrentDomain();
  await loadScripts();
  setupEventListeners();
});

// Get current tab's domain
async function loadCurrentDomain() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab && tab.url) {
      const url = new URL(tab.url);
      currentDomain = url.hostname;
      document.getElementById('currentDomain').textContent = currentDomain;
      document.getElementById('domain').value = currentDomain;
    }
  } catch (error) {
    console.error('Error loading current domain:', error);
    document.getElementById('currentDomain').textContent = 'Недоступно';
  }
}

// Load and display scripts
async function loadScripts() {
  const { scripts = [] } = await chrome.storage.local.get('scripts');
  const filterCheckbox = document.getElementById('filterCurrentDomain');
  const scriptsList = document.getElementById('scriptsList');

  let filteredScripts = scripts;

  if (filterCheckbox.checked && currentDomain) {
    filteredScripts = scripts.filter(script => matchesDomain(currentDomain, script.domain));
  }

  if (filteredScripts.length === 0) {
    scriptsList.innerHTML = '<p class="empty-message">Нет сохранённых скриптов</p>';
    return;
  }

  scriptsList.innerHTML = filteredScripts.map(script => `
    <div class="script-item" data-id="${script.id}">
      <div class="script-header">
        <div>
          <div class="script-title">${escapeHtml(script.name)}</div>
          <div class="script-domain">${escapeHtml(script.domain)}</div>
        </div>
        <span class="script-hotkey">${script.hotkey ? escapeHtml(script.hotkey) : '—'}</span>
      </div>
      <div class="script-actions">
        <button class="btn-small btn-test" data-id="${script.id}">Тест</button>
        <button class="btn-small btn-edit" data-id="${script.id}">Редактировать</button>
        <button class="btn-small btn-delete" data-id="${script.id}">Удалить</button>
      </div>
    </div>
  `).join('');

  // Attach event listeners to action buttons
  scriptsList.querySelectorAll('.btn-delete').forEach(btn => {
    btn.addEventListener('click', () => deleteScript(btn.dataset.id));
  });

  scriptsList.querySelectorAll('.btn-edit').forEach(btn => {
    btn.addEventListener('click', () => editScript(btn.dataset.id));
  });

  scriptsList.querySelectorAll('.btn-test').forEach(btn => {
    btn.addEventListener('click', () => testScript(btn.dataset.id));
  });
}

// Setup event listeners
function setupEventListeners() {
  // Tab switching
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Filter checkbox
  document.getElementById('filterCurrentDomain').addEventListener('change', loadScripts);

  // Hotkey input
  const hotkeyInput = document.getElementById('hotkey');
  hotkeyInput.addEventListener('keydown', captureHotkey);

  // Form submission
  document.getElementById('addScriptForm').addEventListener('submit', saveScript);

  // Cancel button
  document.getElementById('cancelBtn').addEventListener('click', resetForm);
}

// Switch tabs
function switchTab(tabName) {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });

  document.querySelectorAll('.tab-content').forEach(content => {
    content.classList.toggle('active', content.id === `${tabName}-tab`);
  });

  if (tabName === 'scripts') {
    resetForm();
  }
}

// Capture hotkey combination
function captureHotkey(e) {
  e.preventDefault();

  const keys = [];
  if (e.ctrlKey) keys.push('Ctrl');
  if (e.altKey) keys.push('Alt');
  if (e.shiftKey) keys.push('Shift');
  if (e.metaKey) keys.push('Meta');

  const key = e.key;
  if (key && !['Control', 'Alt', 'Shift', 'Meta'].includes(key)) {
    keys.push(key.toUpperCase());
  }

  if (keys.length >= 2) {
    e.target.value = keys.join('+');
  }
}

// Save script
async function saveScript(e) {
  e.preventDefault();

  const domain = document.getElementById('domain').value.trim();
  const name = document.getElementById('scriptName').value.trim();
  const hotkey = document.getElementById('hotkey').value.trim();
  const code = document.getElementById('scriptCode').value.trim();

  if (!domain || !name || !code) {
    showNotification('Заполните все поля', 'error');
    return;
  }

  const { scripts = [] } = await chrome.storage.local.get('scripts');

  if (editingScriptId) {
    // Update existing script
    const index = scripts.findIndex(s => s.id === editingScriptId);
    if (index !== -1) {
      scripts[index] = { ...scripts[index], domain, name, hotkey, code };
    }
  } else {
    // Check for duplicate hotkey on same domain (only if hotkey is provided)
    if (hotkey) {
      const duplicate = scripts.find(s =>
        s.domain === domain && s.hotkey === hotkey
      );

      if (duplicate) {
        showNotification('Этот hotkey уже используется для данного домена', 'error');
        return;
      }
    }

    // Add new script
    const newScript = {
      id: Date.now().toString(),
      domain,
      name,
      hotkey,
      code,
      createdAt: new Date().toISOString()
    };

    scripts.push(newScript);
  }

  await chrome.storage.local.set({ scripts });

  showNotification(editingScriptId ? 'Скрипт обновлён' : 'Скрипт сохранён', 'success');
  resetForm();
  switchTab('scripts');
  await loadScripts();

  // Notify content scripts about updated scripts
  chrome.runtime.sendMessage({ type: 'SCRIPTS_UPDATED' });
}

// Delete script
async function deleteScript(scriptId) {
  if (!confirm('Удалить этот скрипт?')) return;

  const { scripts = [] } = await chrome.storage.local.get('scripts');
  const filtered = scripts.filter(s => s.id !== scriptId);

  await chrome.storage.local.set({ scripts: filtered });
  showNotification('Скрипт удалён', 'success');
  await loadScripts();

  // Notify content scripts
  chrome.runtime.sendMessage({ type: 'SCRIPTS_UPDATED' });
}

// Edit script
async function editScript(scriptId) {
  const { scripts = [] } = await chrome.storage.local.get('scripts');
  const script = scripts.find(s => s.id === scriptId);

  if (!script) return;

  editingScriptId = scriptId;

  document.getElementById('domain').value = script.domain;
  document.getElementById('scriptName').value = script.name;
  document.getElementById('hotkey').value = script.hotkey;
  document.getElementById('scriptCode').value = script.code;

  switchTab('add');

  // Update button text
  const submitBtn = document.querySelector('.btn-primary');
  submitBtn.textContent = 'Обновить скрипт';
}

// Test script on current page
async function testScript(scriptId) {
  const { scripts = [] } = await chrome.storage.local.get('scripts');
  const script = scripts.find(s => s.id === scriptId);

  if (!script) return;

  try {
    // Send message to background script which will execute it using chrome.scripting API
    chrome.runtime.sendMessage({
      type: 'EXECUTE_SCRIPT',
      code: script.code
    }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('Error executing script:', chrome.runtime.lastError);
        showNotification('Ошибка выполнения скрипта', 'error');
      } else if (response && response.success) {
        showNotification('Скрипт выполнен', 'success');
      } else {
        showNotification('Ошибка выполнения: ' + (response?.error || 'Unknown'), 'error');
      }
    });
  } catch (error) {
    console.error('Error executing script:', error);
    showNotification('Ошибка выполнения скрипта', 'error');
  }
}

// Reset form
function resetForm() {
  editingScriptId = null;
  document.getElementById('addScriptForm').reset();
  document.getElementById('domain').value = currentDomain;

  const submitBtn = document.querySelector('.btn-primary');
  submitBtn.textContent = 'Сохранить скрипт';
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

// Show notification
function showNotification(message, type = 'success') {
  const notification = document.createElement('div');
  notification.className = `notification ${type}`;
  notification.textContent = message;

  document.body.appendChild(notification);

  setTimeout(() => {
    notification.remove();
  }, 3000);
}

// Escape HTML
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
