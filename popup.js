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
    const defaultToneSelect = document.getElementById('defaultTone');
    const defaultLanguageInput = document.getElementById('defaultLanguage');
    const promptTemplatesInput = document.getElementById('promptTemplates');
    const saveBtn = document.getElementById('saveBtn');
    const saveStatus = document.getElementById('saveStatus');
    const tokenCount = document.getElementById('tokenCount');

    // Load data
    chrome.storage.local.get(['groqApiKey', 'selectedModel', 'totalTokensUsed', 'defaultTone', 'defaultLanguage', 'promptTemplates'], (result) => {
        if (result.groqApiKey) {
            apiKeyInput.value = result.groqApiKey;
            fetchModelsAndPopulate(result.groqApiKey, result.selectedModel);
        }
        if (result.totalTokensUsed) {
            tokenCount.textContent = result.totalTokensUsed.toLocaleString();
        }
        if (result.defaultTone) defaultToneSelect.value = result.defaultTone;
        if (result.defaultLanguage) defaultLanguageInput.value = result.defaultLanguage;
        if (result.promptTemplates) promptTemplatesInput.value = result.promptTemplates;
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
        const defaultTone = defaultToneSelect.value;
        const defaultLanguage = defaultLanguageInput.value.trim();
        const promptTemplates = promptTemplatesInput.value.trim();

        if (!apiKey) {
            showStatus('Please enter an API Key', 'error');
            return;
        }

        chrome.storage.local.set({ 
            groqApiKey: apiKey, 
            selectedModel: selectedModel,
            defaultTone: defaultTone,
            defaultLanguage: defaultLanguage,
            promptTemplates: promptTemplates
        }, () => {
            showStatus('Settings saved!', 'success');
            // If model wasn't selected, fetch models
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
