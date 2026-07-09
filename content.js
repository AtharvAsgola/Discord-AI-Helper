// content.js

function injectFAB() {
  if (document.getElementById('discord-ai-helper-fab')) return;

  const fab = document.createElement('div');
  fab.id = 'discord-ai-helper-fab';
  fab.title = 'AI Summarize';
  fab.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
      <path d="M12 7v6"></path>
      <path d="M9 10h6"></path>
    </svg>
  `;

  fab.addEventListener('click', handleSummarizeClick);
  document.body.appendChild(fab);
}

function handleSummarizeClick() {
  if (document.getElementById('discord-ai-helper-modal')) return;

  const messageElements = document.querySelectorAll('[id^="message-content-"]');
  if (messageElements.length === 0) {
    showModal('Error', 'No chat messages found on this page. Please open a channel or DM.');
    return;
  }

  // Last 50 messages to keep context small
  const recentMessages = Array.from(messageElements).slice(-50);
  const messagesText = recentMessages.map(el => el.textContent.trim()).join('\n');

  showModal('Summarizing...', '<div class="loader"></div><p style="text-align:center;">Asking Groq to summarize the recent chat...</p>');

  chrome.runtime.sendMessage({ action: 'summarizeChat', messages: messagesText }, (response) => {
    if (chrome.runtime.lastError || !response) {
      updateModal('Error', 'Extension background script not responding. Try reloading the page.');
      return;
    }

    if (response.success) {
      const formattedText = response.summary
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        .replace(/\n/g, '<br>');
      updateModal('Chat Summary', formattedText);
    } else {
      updateModal('Error', response.error || 'Failed to generate summary.');
    }
  });
}

function showModal(title, contentHTML) {
  const modalOverlay = document.createElement('div');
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

  modal.querySelector('.dai-close-btn').addEventListener('click', () => modalOverlay.remove());
  modalOverlay.addEventListener('click', (e) => {
    if (e.target === modalOverlay) modalOverlay.remove();
  });
}

function updateModal(title, contentHTML) {
  const titleEl = document.getElementById('dai-modal-title');
  const bodyEl = document.getElementById('dai-modal-body');
  if (titleEl && bodyEl) {
    titleEl.textContent = title;
    bodyEl.innerHTML = contentHTML;
  }
}

// Discord is a SPA: re-inject if the FAB gets torn out, but debounce so we
// don't hammer the DOM on every single mutation.
let injectScheduled = false;
const observer = new MutationObserver(() => {
  if (injectScheduled) return;
  injectScheduled = true;
  requestAnimationFrame(() => {
    injectScheduled = false;
    if (document.body && !document.getElementById('discord-ai-helper-fab')) {
      injectFAB();
    }
  });
});

function start() {
  injectFAB();
  observer.observe(document.body, { childList: true, subtree: true });
}

if (document.body) {
  start();
} else {
  document.addEventListener('DOMContentLoaded', start);
}