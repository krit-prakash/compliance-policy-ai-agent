const chatHistory = document.getElementById('chat-history');
const userInput = document.getElementById('user-input');
const sendBtn = document.getElementById('send-btn');
const clearBtn = document.getElementById('clear-btn');
const tenantSelect = document.getElementById('tenant-select');

let authToken = null; 

// Silent Login for Demo (Logs in as acme_admin)
async function authenticate() {
    try {
        const formData = new URLSearchParams();
        formData.append('username', 'acme_admin');
        formData.append('password', 'acme_secret_123');

        const response = await fetch('/login', {
            method: 'POST',
            body: formData
        });
        const data = await response.json();
        authToken = data.access_token;
        console.log("Auth successful. Token loaded.");
    } catch (error) {
        console.error("Auth failed:", error);
        alert("Failed to authenticate with the backend.");
    }
}

authenticate();

function scrollToBottom() { chatHistory.scrollTop = chatHistory.scrollHeight; }

function addMessage(text, sender, status = null) {
    const messageDiv = document.createElement('div');
    messageDiv.classList.add('message', sender === 'user' ? 'user-message' : 'ai-message');

    let statusHtml = '';
    if (status) {
        const isVerified = status === 'success' || status === 'Verified';
        statusHtml = `<br><span class="status-badge ${isVerified ? 'status-verified' : 'status-fallback'}">${isVerified ? 'Verified' : 'Fallback'}</span>`;
    }

    messageDiv.innerHTML = `
        <div class="avatar">${sender === 'user' ? 'You' : 'AI'}</div>
        <div class="message-content">
            <p>${text}</p>
            ${statusHtml}
        </div>
    `;
    chatHistory.appendChild(messageDiv);
    scrollToBottom();
}

function showLoading() {
    const loadingDiv = document.createElement('div');
    loadingDiv.classList.add('message', 'ai-message');
    loadingDiv.id = 'loading-message';
    loadingDiv.innerHTML = `
        <div class="avatar">AI</div>
        <div class="message-content">
            <div class="loading-dots"><div class="dot"></div><div class="dot"></div><div class="dot"></div></div>
        </div>
    `;
    chatHistory.appendChild(loadingDiv);
    scrollToBottom();
}

function removeLoading() {
    const loadingDiv = document.getElementById('loading-message');
    if (loadingDiv) loadingDiv.remove();
}

async function sendMessage() {
    const text = userInput.value.trim();
    if (!text) return;

    addMessage(text, 'user');
    userInput.value = '';
    sendBtn.disabled = true;
    showLoading();

    try {
        const response = await fetch('/chat', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${authToken}`
            },
            body: JSON.stringify({ question: text })
        });

        const data = await response.json();
        removeLoading();

        if (response.ok) {
            const isFallback = data.answer.includes("I apologize") || data.answer.includes("cannot verify");
            addMessage(data.answer, 'ai', isFallback ? 'Fallback' : 'Verified');
        } else {
            addMessage(`Error: ${data.detail || 'Something went wrong.'}`, 'ai', 'Fallback');
        }
    } catch (error) {
        removeLoading();
        addMessage(`Network Error: ${error.message}`, 'ai', 'Fallback');
    } finally {
        sendBtn.disabled = false;
        userInput.focus();
    }
}

sendBtn.addEventListener('click', sendMessage);
userInput.addEventListener('keypress', (e) => { if (e.key === 'Enter') sendMessage(); });

clearBtn.addEventListener('click', () => {
    chatHistory.innerHTML = `
        <div class="message ai-message">
            <div class="avatar">AI</div>
            <div class="message-content"><p>Conversation cleared. How can I help you today?</p></div>
        </div>
    `;
});

tenantSelect.addEventListener('change', (e) => {
    addMessage(`Switched context to: ${e.target.options[e.target.selectedIndex].text}`, 'ai');
});