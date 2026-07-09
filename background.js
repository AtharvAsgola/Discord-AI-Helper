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
    return data.data; 
}

async function callGroq(apiKey, model, systemPrompt, userPrompt) {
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
                        { role: 'system', content: systemPrompt },
                        { role: 'user', content: userPrompt }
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
        return true; 
    }
    
    chrome.storage.local.get(['groqApiKey', 'selectedModel', 'defaultTone', 'defaultLanguage', 'promptTemplates'], (result) => {
        if (!result.groqApiKey) {
            sendResponse({ success: false, error: 'API Key not found. Please set it in the extension popup.' });
            return;
        }
        
        const apiKey = result.groqApiKey;
        const model = result.selectedModel || 'llama3-8b-8192'; 
        
        let systemPrompt = '';
        let userPrompt = request.text || '';
        
        const customInstructions = result.promptTemplates ? `\\n\\nUser Custom Instructions: ${result.promptTemplates}` : '';
        
        switch (request.action) {
            case 'summarizeChat':
                systemPrompt = 'You are a helpful AI assistant. Summarize the following chat conversation concisely, picking up on main themes, decisions, and any action items. Keep the tone helpful and professional.' + customInstructions;
                break;
            case 'tldr':
                systemPrompt = 'You are a helpful AI assistant. Provide a very brief TL;DR of the new messages since the user last read the channel. Highlight anything urgent or directed at the user.' + customInstructions;
                break;
            case 'extractActions':
                systemPrompt = 'Scan the following chat and extract any tasks, decisions, or deadlines into a clean list. If there are none, simply state that no action items were found.' + customInstructions;
                break;
            case 'vibeCheck':
                systemPrompt = 'You are a tone analyzer. Evaluate the following drafted message. Does it sound harsh, unclear, or inappropriate? Give brief, constructive feedback on how it comes across. Suggestion only.' + customInstructions;
                break;
            case 'explainText':
                systemPrompt = 'Explain the following message in plain English. If it contains slang, technical jargon, or inside jokes, break them down clearly.' + customInstructions;
                break;
            case 'translateText':
                const lang = result.defaultLanguage || 'English';
                systemPrompt = `Translate the following message into ${lang}. Maintain the original tone and intent. Only return the translation.` + customInstructions;
                break;
            case 'draftReply':
                const tone = request.tone || result.defaultTone || 'Casual';
                systemPrompt = `You are helping draft a reply for a Discord chat. Based on the context provided, write a response in a ${tone} tone. Return ONLY the drafted text, no explanations.` + customInstructions;
                break;
            default:
                sendResponse({ success: false, error: 'Unknown action' });
                return;
        }

        if (['summarizeChat', 'tldr', 'extractActions', 'vibeCheck', 'explainText', 'translateText', 'draftReply'].includes(request.action)) {
            callGroq(apiKey, model, systemPrompt, userPrompt)
                .then(summary => sendResponse({ success: true, summary }))
                .catch(error => sendResponse({ success: false, error: error.message }));
        }
    });
    
    return true; 
});
