// content.js
// --- CONFIGURATION ---
// Discord's DOM obfuscation means this selector might break in the future. 
// Check DevTools for the "Unread Messages" divider element if TL;DR stops finding the bookmark.
const UNREAD_DIVIDER_SELECTOR = '[aria-label="Unread Messages"], [class*="divider-"] > span';

// --- UTILS ---
function debounceRAF(fn) {
    let ticking = false;
    return function() {
        if (!ticking) {
            window.requestAnimationFrame(() => {
                fn();
                ticking = false;
            });
            ticking = true;
        }
    };
}

function getRecentMessages(fromDivider = false) {
    const messageElements = Array.from(document.querySelectorAll('[id^="message-content-"]'));
    if (messageElements.length === 0) return null;
    
    if (fromDivider) {
        const divider = document.querySelector(UNREAD_DIVIDER_SELECTOR);
        if (divider) {
            // Find messages physically positioned after the divider in the DOM
            const newMsgs = messageElements.filter(el => 
                divider.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING
            );
            if (newMsgs.length > 0) {
                return newMsgs.map(el => el.textContent.trim()).join('\\n');
            }
        }
        console.log("Discord AI: Unread divider not found or no new messages. Falling back to last 50.");
    }
    
    const recent = messageElements.slice(-50);
    return recent.map(el => el.textContent.trim()).join('\\n');
}

async function insertTextIntoSlate(text) {
    const textbox = document.querySelector('[role="textbox"]');
    if (!textbox) return;

    textbox.focus();

    // Slate syncs its internal model on paste events, unlike raw insertText.
    try {
        const dt = new DataTransfer();
        dt.setData('text/plain', text);
        const pasteEvent = new ClipboardEvent('paste', {
            clipboardData: dt,
            bubbles: true,
            cancelable: true,
        });
        textbox.dispatchEvent(pasteEvent);
    } catch (err) {
        // Fallback: write to the real clipboard and let the user paste,
        // or use execCommand paste if permission is granted.
        await navigator.clipboard.writeText(text);
        document.execCommand('paste');
    }
}


// --- DOM INJECTION ---
function injectFAB() {
    if (document.getElementById('discord-ai-helper-fab')) return;

    const fab = document.createElement('div');
    fab.id = 'discord-ai-helper-fab';
    fab.innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
            <path d="M12 7v6"></path>
            <path d="M9 10h6"></path>
        </svg>
    `;
    
    const menu = document.createElement('div');
    menu.id = 'discord-ai-fab-menu';
    menu.className = 'dai-fab-menu';
    menu.innerHTML = `
        <button class="dai-fab-menu-item" id="dai-menu-summarize">Summarize Chat (Last 50)</button>
        <button class="dai-fab-menu-item" id="dai-menu-tldr">TL;DR (Since Last Read)</button>
        <button class="dai-fab-menu-item" id="dai-menu-actions">Extract Action Items</button>
    `;
    
    fab.addEventListener('click', (e) => {
        e.stopPropagation();
        menu.classList.toggle('active');
    });
    
    document.body.addEventListener('click', () => {
        menu.classList.remove('active');
    });

    document.body.appendChild(fab);
    document.body.appendChild(menu);
    
    document.getElementById('dai-menu-summarize').addEventListener('click', () => handleAction('summarizeChat', 'Chat Summary', getRecentMessages(false)));
    document.getElementById('dai-menu-tldr').addEventListener('click', () => handleAction('tldr', 'TL;DR', getRecentMessages(true)));
    document.getElementById('dai-menu-actions').addEventListener('click', () => handleAction('extractActions', 'Action Items', getRecentMessages(false)));
}

function injectTextboxButtons() {
    const textbox = document.querySelector('[role="textbox"]');
    if (!textbox) return;
    if (document.getElementById('dai-input-tools')) { positionInputTools(); return; }

    const container = document.createElement('div');
    container.id = 'dai-input-tools';
    container.className = 'dai-input-container';
    container.innerHTML = `
        <button class="dai-input-btn" id="dai-btn-draft">✨ Draft Reply</button>
        <button class="dai-input-btn" id="dai-btn-vibe">🔮 Vibe Check</button>
    `;
    document.body.appendChild(container);   // body, NOT React's wrapper
    positionInputTools();

    document.getElementById('dai-btn-draft').addEventListener('click', (e) => {
        e.preventDefault();
        const context = getRecentMessages(false);
        if (!context) { showToast("No chat history found to draft a reply from."); return; }
        showToast("Drafting reply...");
        chrome.runtime.sendMessage({ action: 'draftReply', text: context }, (response) => {
            if (chrome.runtime.lastError || !response || !response.success) {
                showToast(response?.error || 'Failed to draft reply.');
                return;
            }
            insertTextIntoSlate(response.summary);
            showToast("Draft inserted! Review before sending.");
        });
    });

    document.getElementById('dai-btn-vibe').addEventListener('click', (e) => {
        e.preventDefault();
        const currentDraft = textbox.textContent.trim();
        if (!currentDraft) { showToast("Type something first to check its vibe!"); return; }
        handleAction('vibeCheck', 'Vibe Check', currentDraft);
    });
}

function positionInputTools() {
    const container = document.getElementById('dai-input-tools');
    const textbox = document.querySelector('[role="textbox"]');
    if (!container || !textbox) return;
    const rect = textbox.getBoundingClientRect();
    container.style.position = 'fixed';
    container.style.left = `${rect.left}px`;
    container.style.top = `${rect.top - 40}px`;
    container.style.zIndex = '9999';
}

// --- EVENT LISTENERS ---
document.addEventListener('mouseup', (e) => {
    // Clean up existing tooltip
     const existing = document.getElementById('dai-selection-tooltip');
    if (existing && existing.contains(e.target)) return;
    if (existing) existing.remove();
    
    const selection = window.getSelection();
    const text = selection.toString().trim();
    if (!text) return;
    
    const anchor = selection.anchorNode;
    if (!anchor) return;
    
    // Scope check: must be inside chat messages
    const isChat = anchor.nodeType === 3 
        ? anchor.parentElement.closest('[id^="chat-messages-"], [class*="scroller-"], [class*="chatContent"]')
        : anchor.closest('[id^="chat-messages-"], [class*="scroller-"], [class*="chatContent"]');
        
    if (!isChat) return;
    if (anchor.parentElement && anchor.parentElement.closest('[role="textbox"]')) return;
    
    const tooltip = document.createElement('div');
    tooltip.id = 'dai-selection-tooltip';
    tooltip.className = 'dai-selection-tooltip';
    tooltip.style.left = `${e.pageX + 10}px`;
    tooltip.style.top = `${e.pageY + 10}px`;

    tooltip.innerHTML = `
        <button class="dai-tooltip-btn" id="dai-btn-explain">Explain</button>
        <button class="dai-tooltip-btn" id="dai-btn-translate">Translate</button>
    `;

    document.body.appendChild(tooltip);
    
    document.getElementById('dai-btn-explain').addEventListener('click', () => {
        tooltip.remove();
        handleAction('explainText', 'Explain Selection', text);
    });
    
    document.getElementById('dai-btn-translate').addEventListener('click', () => {
        tooltip.remove();
        handleAction('translateText', 'Translate Selection', text);
    });
});

// --- UI HANDLERS ---
function handleAction(actionType, title, textPayload) {
    if (!textPayload) {
        showModal('Error', 'No text found to process.');
        return;
    }
    
    showModal(title, '<div class="loader"></div><p style="text-align: center;">Asking Groq...</p>');
    
    chrome.runtime.sendMessage({ action: actionType, text: textPayload }, (response) => {
        if (!response) {
            updateModal('Error', 'Extension background script not responding. Try reloading.');
            return;
        }

        if (response.success) {
            let formattedText = response.summary
                .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
                .replace(/\*(.*?)\*/g, '<em>$1</em>')
                .replace(/\n/g, '<br>');
            updateModal(title, formattedText);
        } else {
            updateModal('Error', response.error || 'Failed to perform action.');
        }
    });
}

function showModal(title, contentHTML) {
    let modalOverlay = document.getElementById('discord-ai-helper-overlay');
    
    if (!modalOverlay) {
        modalOverlay = document.createElement('div');
        modalOverlay.id = 'discord-ai-helper-overlay';
        
        const modal = document.createElement('div');
        modal.id = 'discord-ai-helper-modal';
        
        modal.innerHTML = `
            <div class="dai-modal-header">
                <h2 id="dai-modal-title">${title}</h2>
                <button class="dai-close-btn">&times;</button>
            </div>
            <div class="dai-modal-body" id="dai-modal-body">
                ${contentHTML}
            </div>
        `;

        modalOverlay.appendChild(modal);
        document.body.appendChild(modalOverlay);

        modal.querySelector('.dai-close-btn').addEventListener('click', () => {
            modalOverlay.remove();
        });
        modalOverlay.addEventListener('click', (e) => {
            if (e.target === modalOverlay) modalOverlay.remove();
        });
    } else {
        updateModal(title, contentHTML);
    }
}

function updateModal(title, contentHTML) {
    const titleEl = document.getElementById('dai-modal-title');
    const bodyEl = document.getElementById('dai-modal-body');
    if (titleEl && bodyEl) {
        titleEl.textContent = title;
        bodyEl.innerHTML = contentHTML;
    }
}

function showToast(message) {
    let existing = document.getElementById('dai-toast');
    if (existing) existing.remove();
    
    const toast = document.createElement('div');
    toast.id = 'dai-toast';
    toast.className = 'dai-toast';
    toast.textContent = message;
    
    document.body.appendChild(toast);
    
    setTimeout(() => {
        if (toast.parentElement) toast.remove();
    }, 5000);
}

// --- OBSERVER ---
const debouncedObserver = debounceRAF(() => {
    injectFAB();
    injectTextboxButtons();
});

const observer = new MutationObserver(() => {
    debouncedObserver();
});

if (document.body) {
    debouncedObserver();
    observer.observe(document.body, { childList: true, subtree: true });
} else {
    document.addEventListener('DOMContentLoaded', () => {
        debouncedObserver();
        observer.observe(document.body, { childList: true, subtree: true });
    });
}