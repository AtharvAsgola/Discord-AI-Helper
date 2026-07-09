document.addEventListener('DOMContentLoaded', () => {
    // Tabs
    const tabBtns = document.querySelectorAll('.tab-btn');
    const tabContents = document.querySelectorAll('.tab-content');

    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            tabBtns.forEach(b => b.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));
            
            btn.classList.add('active');
            document.getElementById(btn.dataset.tab).classList.add('active');
        });
    });

    // Elements
    const apiKeyInput = document.getElementById('apiKey');
    const modelSelect = document.getElementById('modelSelect');
    const saveBtn = document.getElementById('saveBtn');
    const saveStatus = document.getElementById('saveStatus');
    const tokenCount = document.getElementById('tokenCount');

    // Load data
    chrome.storage.local.get(['groqApiKey', 'selectedModel', 'totalTokensUsed'], (result) => {
        if (result.groqApiKey) {
            apiKeyInput.value = result.groqApiKey;
            fetchModelsAndPopulate(result.groqApiKey, result.selectedModel);
        }
        if (result.totalTokensUsed) {
            tokenCount.textContent = result.totalTokensUsed.toLocaleString();
        }
    });

    // Update tokens periodically if dashboard is open
    setInterval(() => {
        chrome.storage.local.get(['totalTokensUsed'], (result) => {
            if (result.totalTokensUsed) {
                tokenCount.textContent = result.totalTokensUsed.toLocaleString();
            }
        });
    }, 2000);

    function fetchModelsAndPopulate(apiKey, selectedModel) {
        modelSelect.innerHTML = '<option value="">Loading models...</option>';
        modelSelect.disabled = true;

        chrome.runtime.sendMessage({ action: 'fetchModels', apiKey }, (response) => {
            if (response && response.success) {
                modelSelect.innerHTML = '';
                // Filter for useful models (chat)
                const models = response.models.filter(m => m.id.includes('llama') || m.id.includes('mixtral') || m.id.includes('gemma'));
                models.sort((a, b) => a.id.localeCompare(b.id));

                if (models.length === 0) {
                     modelSelect.innerHTML = '<option value="">No chat models found.</option>';
                     return;
                }

                models.forEach(model => {
                    const option = document.createElement('option');
                    option.value = model.id;
                    option.textContent = model.id;
                    if (model.id === selectedModel) {
                        option.selected = true;
                    }
                    modelSelect.appendChild(option);
                });
                modelSelect.disabled = false;
            } else {
                modelSelect.innerHTML = '<option value="">Failed to load models.</option>';
                showStatus('Failed to load models: ' + (response?.error || 'Unknown error'), 'error');
            }
        });
    }

    saveBtn.addEventListener('click', () => {
        const apiKey = apiKeyInput.value.trim();
        const selectedModel = modelSelect.value;

        if (!apiKey) {
            showStatus('Please enter an API Key', 'error');
            return;
        }

        chrome.storage.local.set({ groqApiKey: apiKey, selectedModel: selectedModel }, () => {
            showStatus('Settings saved!', 'success');
            // If model wasn't selected (e.g. first time saving key), fetch models
            if (!selectedModel || modelSelect.options.length <= 1) {
                fetchModelsAndPopulate(apiKey, '');
            }
        });
    });

    function showStatus(msg, type) {
        saveStatus.textContent = msg;
        saveStatus.className = 'status-msg ' + type;
        setTimeout(() => {
            saveStatus.textContent = '';
            saveStatus.className = 'status-msg';
        }, 3000);
    }
});
