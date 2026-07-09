const GROQ_API_URL = 'https://api.groq.com/openai/v1';

async function fetchModels(apiKey) {
    const response = await fetch(`${GROQ_API_URL}/models`, {
        headers: { 'Authorization': `Bearer ${apiKey}` }
    });
    if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error?.message || `HTTP error! status: ${response.status}`);
    }
    const data = await response.json();
    return data.data; // List of models from Groq
}

async function summarizeChat(apiKey, model, messagesText) {
    let retries = 3;
    let delay = 1000;
    while (retries > 0) {
        try {
            const response = await fetch(`${GROQ_API_URL}/chat/completions`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${apiKey}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    model: model,
                    messages: [
                        { role: 'system', content: 'You are a helpful AI assistant. Summarize the following chat conversation concisely, picking up on main themes, decisions, and any action items. Keep the tone helpful and professional.' },
                        { role: 'user', content: messagesText }
                    ]
                })
            });
            
            if (response.status === 429) {
                retries--;
                if (retries === 0) throw new Error('Rate limit exceeded. Please try again later.');
                await new Promise(res => setTimeout(res, delay));
                delay *= 2; // exponential backoff
                continue;
            }
            
            if (!response.ok) {
                const errData = await response.json().catch(() => ({}));
                throw new Error(errData.error?.message || `HTTP error! status: ${response.status}`);
            }
            
            const data = await response.json();
            
            // Exact token usage from response payload
            if (data.usage && data.usage.total_tokens) {
                chrome.storage.local.get(['totalTokensUsed'], (result) => {
                    const current = result.totalTokensUsed || 0;
                    chrome.storage.local.set({ totalTokensUsed: current + data.usage.total_tokens });
                });
            }
            
            return data.choices[0].message.content;
        } catch (error) {
            if (retries === 0 || !error.message.includes('Rate limit')) throw error;
            retries--;
        }
    }
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'fetchModels') {
        fetchModels(request.apiKey)
            .then(models => sendResponse({ success: true, models }))
            .catch(error => sendResponse({ success: false, error: error.message }));
        return true; // async
    }
    
    if (request.action === 'summarizeChat') {
        chrome.storage.local.get(['groqApiKey', 'selectedModel'], (result) => {
            if (!result.groqApiKey) {
                sendResponse({ success: false, error: 'API Key not found. Please set it in the extension popup.' });
                return;
            }
            const model = result.selectedModel || 'llama3-8b-8192'; 
            summarizeChat(result.groqApiKey, model, request.messages)
                .then(summary => sendResponse({ success: true, summary }))
                .catch(error => sendResponse({ success: false, error: error.message }));
        });
        return true; // async
    }
});
