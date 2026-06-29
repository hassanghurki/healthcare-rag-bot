const chatContainer = document.getElementById('chat-container');
const userInput = document.getElementById('user-input');
const sendBtn = document.getElementById('send-btn');
const stopBtn = document.getElementById('stop-btn');

let abortController = null;
let isStreaming = false;

let currentCardElement = null;
let cardBodyElement = null;
let typingIndicatorElement = null;

// Auto-resize textarea
userInput.addEventListener('input', function () {
    this.style.height = 'auto';
    this.style.height = Math.min(this.scrollHeight, 120) + 'px';
});

// Handle Enter key
userInput.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
});

sendBtn.addEventListener('click', sendMessage);

stopBtn.addEventListener('click', () => {
    if (abortController) {
        abortController.abort();
    }
});

// 12-hour formatted time (e.g. 10:45 AM)
function getFormattedTime() {
    const date = new Date();
    let hours = date.getHours();
    let minutes = date.getMinutes();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12;
    minutes = minutes < 10 ? '0' + minutes : minutes;
    return hours + ':' + minutes + ' ' + ampm;
}

// Extract topic from response or query
function extractTopic(text) {
    if (!text) return "Medical Query";
    const lower = text.toLowerCase();
    if (lower.includes("diabet")) return "Diabetes";
    if (lower.includes("cholesterol")) return "Cholesterol";
    if (lower.includes("heart") || lower.includes("cardio")) return "Cardiology";
    if (lower.includes("skin") || lower.includes("rash") || lower.includes("dermat")) return "Dermatology";
    if (lower.includes("fever") || lower.includes("cold") || lower.includes("cough")) return "General Medicine";
    if (lower.includes("cancer") || lower.includes("tumor") || lower.includes("oncolog")) return "Oncology";
    if (lower.includes("blood pressure") || lower.includes("hypertension")) return "Hypertension";
    if (lower.includes("thyroid") || lower.includes("hormone")) return "Endocrinology";
    if (lower.includes("kidney") || lower.includes("renal")) return "Nephrology";
    if (lower.includes("liver") || lower.includes("hepat")) return "Hepatology";
    if (lower.includes("brain") || lower.includes("nerv") || lower.includes("neurolog")) return "Neurology";
    if (lower.includes("pregnan") || lower.includes("obstet")) return "Obstetrics";
    if (lower.includes("child") || lower.includes("pediat")) return "Pediatrics";
    if (lower.includes("hello") || lower.includes("hi ") || lower.includes("welcome")) return "Greeting";
    return "Clinical Inquiry";
}

// Vanilla Markdown Parser with Paragraph Wrapper grouping
function parseMarkdown(text) {
    if (!text) return '';

    // Escape HTML
    let html = text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    // Headings
    html = html.replace(/^### (.*?)$/gm, '<h3 class="md-h3">$1</h3>');
    html = html.replace(/^## (.*?)$/gm, '<h2 class="md-h2">$1</h2>');

    // Bold
    html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

    // Italic
    html = html.replace(/\*(.*?)\*/g, '<em>$1</em>');

    // Inline Code
    html = html.replace(/`(.*?)`/g, '<code class="md-code">$1</code>');

    // Lists line-by-line grouping
    const lines = html.split('\n');
    let inOl = false;
    let inUl = false;
    let processedLines = [];

    for (let line of lines) {
        const olMatch = line.match(/^(\d+)\.\s+(.*)$/);
        const ulMatch = line.match(/^[-*]\s+(.*)$/);

        if (olMatch) {
            if (inUl) {
                processedLines.push('</ul>');
                inUl = false;
            }
            if (!inOl) {
                processedLines.push('<ol class="md-ol">');
                inOl = true;
            }
            processedLines.push(`<li>${olMatch[2]}</li>`);
        } else if (ulMatch) {
            if (inOl) {
                processedLines.push('</ol>');
                inOl = false;
            }
            if (!inUl) {
                processedLines.push('<ul class="md-ul">');
                inUl = true;
            }
            processedLines.push(`<li>${ulMatch[1]}</li>`);
        } else {
            if (inOl) {
                processedLines.push('</ol>');
                inOl = false;
            }
            if (inUl) {
                processedLines.push('</ul>');
                inUl = false;
            }
            processedLines.push(line);
        }
    }

    if (inOl) processedLines.push('</ol>');
    if (inUl) processedLines.push('</ul>');

    // Form Paragraph Blocks
    let currentParagraph = [];
    let finalHtml = [];

    for (let line of processedLines) {
        const trimmed = line.trim();
        if (trimmed === '') {
            if (currentParagraph.length > 0) {
                finalHtml.push('<p>' + currentParagraph.join('<br>') + '</p>');
                currentParagraph = [];
            }
        } else if (trimmed.startsWith('<h') || trimmed.startsWith('</h') ||
            trimmed.startsWith('<ol') || trimmed.startsWith('</ol') ||
            trimmed.startsWith('<ul') || trimmed.startsWith('</ul') ||
            trimmed.startsWith('<li') || trimmed.startsWith('</li')) {
            if (currentParagraph.length > 0) {
                finalHtml.push('<p>' + currentParagraph.join('<br>') + '</p>');
                currentParagraph = [];
            }
            finalHtml.push(line);
        } else {
            currentParagraph.push(line);
        }
    }

    if (currentParagraph.length > 0) {
        finalHtml.push('<p>' + currentParagraph.join('<br>') + '</p>');
    }

    return finalHtml.join('\n');
}

// Get Pipeline Badge HTML
function getPipelineBadgeHtml(type, count) {
    let bg, border, text, label;
    switch (type) {
        case 'router':
            bg = '#f0fdf4'; border = '#bbf7d0'; text = '#15803d'; label = '⇢ router';
            break;
        case 'vectordb':
            bg = '#eff6ff'; border = '#bfdbfe'; text = '#1d4ed8'; label = '◈ vector db';
            break;
        case 'gpt4o':
            bg = '#faf5ff'; border = '#e9d5ff'; text = '#7c3aed'; label = '◆ gpt-4o-mini';
            break;
        case 'smalltalk':
            bg = '#f0fdf4'; border = '#bbf7d0'; text = '#15803d'; label = '◇ direct';
            break;
        case 'error':
            bg = '#fef2f2'; border = '#fecaca'; text = '#dc2626'; label = '✕ error';
            break;
        case 'sources':
            bg = '#f9fafb'; border = '#e5e7eb'; text = '#4b5563'; label = `▪ sources: ${count || 4}`;
            break;
        case 'stopped':
            bg = '#f3f4f6'; border = '#d1d5db'; text = '#4b5563'; label = '✕ stopped';
            break;
        default:
            bg = '#f3f4f6'; border = '#e5e7eb'; text = '#4b5563'; label = type;
    }
    return `<span class="pipeline-badge" style="background-color: ${bg}; border: 1px solid ${border}; color: ${text};">${label}</span>`;
}

// Generate Footer HTML
function renderCardFooter(badgeTypes, time, sourcesCount) {
    let badgesHtml = '';
    badgeTypes.forEach(type => {
        badgesHtml += getPipelineBadgeHtml(type, sourcesCount);
    });
    return `
        <div class="badge-row">${badgesHtml}</div>
        <div class="card-time">${time}</div>
    `;
}

// Append user response
function appendUserMessage(text) {
    const row = document.createElement('div');
    row.className = 'message-row user';

    const bubble = document.createElement('div');
    bubble.className = 'message-bubble user';
    bubble.textContent = text;
    row.appendChild(bubble);

    const avatar = document.createElement('div');
    avatar.className = 'user-avatar-small';
    avatar.textContent = 'HM';
    row.appendChild(avatar);

    chatContainer.appendChild(row);
    chatContainer.scrollTop = chatContainer.scrollHeight;
}

// Show Bouncing Typing indicator card shell
function showTypingIndicator() {
    if (typingIndicatorElement) return;

    typingIndicatorElement = document.createElement('div');
    typingIndicatorElement.className = 'message-row assistant';
    typingIndicatorElement.id = 'typing-indicator';

    const avatar = document.createElement('div');
    avatar.className = 'assistant-avatar-small';
    avatar.textContent = '🤖';
    typingIndicatorElement.appendChild(avatar);

    const card = document.createElement('div');
    card.className = 'report-card';
    card.innerHTML = `
        <div class="card-header">
            <div class="card-header-left">
                <span class="report-icon">⚕</span>
                <span class="report-title">Chatbot</span>
            </div>
            <div class="card-header-right">
                <span class="topic-badge" style="background-color: #f3f4f6; color: #6b7280;">Processing...</span>
            </div>
        </div>
        <div class="card-body" style="min-height: 40px; display: flex; align-items: center;">
            <div class="bouncing-dots">
                <div class="bouncing-dot"></div>
                <div class="bouncing-dot"></div>
                <div class="bouncing-dot"></div>
            </div>
        </div>
    `;
    typingIndicatorElement.appendChild(card);
    chatContainer.appendChild(typingIndicatorElement);
    chatContainer.scrollTop = chatContainer.scrollHeight;
}

// Remove typing indicator
function removeTypingIndicator() {
    if (typingIndicatorElement) {
        typingIndicatorElement.remove();
        typingIndicatorElement = null;
    }
}

// Start Stream Card shell
function startStreamCard() {
    const row = document.createElement('div');
    row.className = 'message-row assistant';

    const avatar = document.createElement('div');
    avatar.className = 'assistant-avatar-small';
    avatar.textContent = '🤖';
    row.appendChild(avatar);

    const card = document.createElement('div');
    card.className = 'report-card';

    card.innerHTML = `
        <div class="card-header">
            <div class="card-header-left">
                <span class="report-icon">⚕</span>
                <span class="report-title">Chatbot</span>
            </div>
            <div class="card-header-right">
                <span class="focus-label">Focus:</span>
                <span class="topic-badge" id="current-topic">Medical Query</span>
                <span class="confidence-badge info" id="current-pill">Info</span>
            </div>
        </div>
        <div class="card-body"></div>
    `;

    row.appendChild(card);
    chatContainer.appendChild(row);
    chatContainer.scrollTop = chatContainer.scrollHeight;

    return {
        card: card,
        body: card.querySelector('.card-body')
    };
}

function finalizeCardSuccess(card, badges) {
    isStreaming = false;
    userInput.disabled = false;
    userInput.style.opacity = '1';
    userInput.style.cursor = 'text';
    sendBtn.style.display = 'flex';
    stopBtn.style.display = 'none';
    userInput.focus();

    if (card) {
        const footer = document.createElement('div');
        footer.className = 'card-footer';
        footer.innerHTML = renderCardFooter(badges, getFormattedTime(), 4);
        card.appendChild(footer);
    }

    currentCardElement = null;
    cardBodyElement = null;
    abortController = null;
    chatContainer.scrollTop = chatContainer.scrollHeight;
}

function finalizeCardStopped(card, body, text) {
    isStreaming = false;
    userInput.disabled = false;
    userInput.style.opacity = '1';
    userInput.style.cursor = 'text';
    sendBtn.style.display = 'flex';
    stopBtn.style.display = 'none';
    userInput.focus();

    if (card && body) {
        if (!text) {
            body.innerHTML = parseMarkdown('Request stopped by user.');
        }
        const footer = document.createElement('div');
        footer.className = 'card-footer';
        footer.innerHTML = renderCardFooter(['stopped'], getFormattedTime(), 0);
        card.appendChild(footer);
    } else {
        appendErrorCard('Request stopped by user.', ['stopped']);
    }

    currentCardElement = null;
    cardBodyElement = null;
    abortController = null;
    chatContainer.scrollTop = chatContainer.scrollHeight;
}

function finalizeCardConnectionError(card, body) {
    isStreaming = false;
    userInput.disabled = false;
    userInput.style.opacity = '1';
    userInput.style.cursor = 'text';
    sendBtn.style.display = 'flex';
    stopBtn.style.display = 'none';
    userInput.focus();

    const errText = 'Unable to reach the clinical server. Ensure the backend is running on port 8502.';
    if (card && body) {
        body.innerHTML = parseMarkdown(errText);
        const pill = card.querySelector('#current-pill');
        if (pill) {
            pill.className = 'confidence-badge warning';
            pill.textContent = 'Error';
        }
        const footer = document.createElement('div');
        footer.className = 'card-footer';
        footer.innerHTML = renderCardFooter(['error'], getFormattedTime(), 0);
        card.appendChild(footer);
    } else {
        appendErrorCard(errText, ['error']);
    }

    currentCardElement = null;
    cardBodyElement = null;
    abortController = null;
    chatContainer.scrollTop = chatContainer.scrollHeight;
}

function finalizeCardError(card, body, message) {
    isStreaming = false;
    userInput.disabled = false;
    userInput.style.opacity = '1';
    userInput.style.cursor = 'text';
    sendBtn.style.display = 'flex';
    stopBtn.style.display = 'none';
    userInput.focus();

    if (card && body) {
        body.innerHTML = parseMarkdown(message);
        const pill = card.querySelector('#current-pill');
        if (pill) {
            pill.className = 'confidence-badge warning';
            pill.textContent = 'Error';
        }
        const footer = document.createElement('div');
        footer.className = 'card-footer';
        footer.innerHTML = renderCardFooter(['error'], getFormattedTime(), 0);
        card.appendChild(footer);
    } else {
        appendErrorCard(message, ['error']);
    }

    currentCardElement = null;
    cardBodyElement = null;
    abortController = null;
    chatContainer.scrollTop = chatContainer.scrollHeight;
}

function appendErrorCard(text, badges) {
    const row = document.createElement('div');
    row.className = 'message-row assistant';

    const avatar = document.createElement('div');
    avatar.className = 'assistant-avatar-small';
    avatar.textContent = '🤖';
    row.appendChild(avatar);

    const card = document.createElement('div');
    card.className = 'report-card';
    card.innerHTML = `
        <div class="card-header">
            <div class="card-header-left">
                <span class="report-icon">⚕</span>
                <span class="report-title">Chatbot</span>
            </div>
            <div class="card-header-right">
                <span class="focus-label">Focus:</span>
                <span class="topic-badge">Error</span>
                <span class="confidence-badge warning">Error</span>
            </div>
        </div>
        <div class="card-body">
            ${parseMarkdown(text)}
        </div>
        <div class="card-footer">
            <div class="badge-row">
                ${badges.map(b => getPipelineBadgeHtml(b, 0)).join('')}
            </div>
            <div class="card-time">${getFormattedTime()}</div>
        </div>
    `;
    row.appendChild(card);
    chatContainer.appendChild(row);
    chatContainer.scrollTop = chatContainer.scrollHeight;
}

// Render Welcome Message on page load
function appendWelcomeCard() {
    const row = document.createElement('div');
    row.className = 'message-row assistant no-animation';

    const avatar = document.createElement('div');
    avatar.className = 'assistant-avatar-small';
    avatar.textContent = '🤖';
    row.appendChild(avatar);

    const card = document.createElement('div');
    card.className = 'report-card';
    card.innerHTML = `
        <div class="card-header">
            <div class="card-header-left">
                <span class="report-icon">⚕</span>
                <span class="report-title">Chatbot</span>
            </div>
            <div class="card-header-right">
                <span class="focus-label">Focus:</span>
                <span class="topic-badge">Welcome</span>
            </div>
        </div>
        <div class="card-body">
            Hello! How can I assist you with your medical concerns today? I have access to the MedQuAD clinical database and can provide evidence-based information on a wide range of conditions.
        </div>
        <div class="card-footer">
            <div class="badge-row"></div>
            <div class="card-time">${getFormattedTime()}</div>
        </div>
    `;
    row.appendChild(card);
    chatContainer.appendChild(row);
    chatContainer.scrollTop = chatContainer.scrollHeight;
}

// Submit message and start stream reading
async function sendMessage() {
    const text = userInput.value.trim();
    if (!text || isStreaming) return;

    userInput.value = '';
    userInput.style.height = '44px';

    isStreaming = true;
    userInput.disabled = true;
    userInput.style.opacity = '0.6';
    userInput.style.cursor = 'not-allowed';
    sendBtn.style.display = 'none';
    stopBtn.style.display = 'flex';

    appendUserMessage(text);
    showTypingIndicator();

    abortController = new AbortController();
    let assistantText = '';
    let badgeList = [];
    let isSmalltalk = false;
    let refinedQuery = '';

    try {
        const response = await fetch('http://localhost:8502/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: text }),
            signal: abortController.signal
        });

        removeTypingIndicator();

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const streamData = startStreamCard();
        currentCardElement = streamData.card;
        cardBodyElement = streamData.body;

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop(); // save incomplete line in buffer

            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed.startsWith('data: ')) continue;

                try {
                    const data = JSON.parse(trimmed.slice(6));

                    if (data.type === 'meta') {
                        isSmalltalk = data.is_smalltalk;
                        refinedQuery = data.refined_query || '';

                        // Update Header Topic
                        const topic = extractTopic(isSmalltalk ? text : (refinedQuery || text));
                        const topicBadge = currentCardElement.querySelector('#current-topic');
                        if (topicBadge) {
                            topicBadge.textContent = topic;
                        }

                        // Update Badge configurations
                        if (isSmalltalk) {
                            badgeList = ['router', 'smalltalk'];
                            const pill = currentCardElement.querySelector('#current-pill');
                            if (pill) {
                                pill.className = 'confidence-badge info';
                                pill.textContent = 'General';
                            }
                        } else {
                            badgeList = ['router', 'vectordb', 'sources', 'gpt4o'];
                        }
                    } else if (data.type === 'token') {
                        assistantText += data.text;
                        cardBodyElement.innerHTML = parseMarkdown(assistantText);

                        // Dynamic low confidence warning check
                        if (!isSmalltalk && (assistantText.toLowerCase().includes("don't have sufficient information") ||
                            assistantText.toLowerCase().includes("don't have sufficient"))) {
                            const pill = currentCardElement.querySelector('#current-pill');
                            if (pill) {
                                pill.className = 'confidence-badge warning';
                                pill.textContent = 'Low Confidence';
                            }
                        }
                        chatContainer.scrollTop = chatContainer.scrollHeight;
                    } else if (data.type === 'error') {
                        removeTypingIndicator();
                        finalizeCardError(currentCardElement, cardBodyElement, data.answer);
                        return;
                    }
                } catch (e) {
                    console.error("Error parsing chunk JSON:", e, line);
                }
            }
        }

        finalizeCardSuccess(currentCardElement, badgeList);

    } catch (error) {
        removeTypingIndicator();
        if (error.name === 'AbortError') {
            finalizeCardStopped(currentCardElement, cardBodyElement, assistantText);
        } else {
            finalizeCardConnectionError(currentCardElement, cardBodyElement);
        }
    }
}

// Initialize UI
document.addEventListener('DOMContentLoaded', () => {
    appendWelcomeCard();
    userInput.focus();
});
