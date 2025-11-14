const form = document.getElementById('chat-form');
const qInput = document.getElementById('q');
const traceEl = document.getElementById('trace');
const messagesEl = document.getElementById('messages');

const cid = (self.crypto?.randomUUID?.() || Math.random().toString(36).slice(2));

function addTrace(text) {
  const li = document.createElement('li');
  li.textContent = text;
  traceEl.appendChild(li);
  traceEl.scrollTop = traceEl.scrollHeight;
}
function addMsg(role, text) {
  const div = document.createElement('div');
  div.className = `msg ${role}`;
  div.textContent = text;
  messagesEl.appendChild(div);
  messagesEl.scrollTop = messagesEl.scrollHeight;
}

form.addEventListener('submit', (e) => {
  e.preventDefault();
  const q = qInput.value.trim();
  if (!q) return;

  addMsg('user', q);
  qInput.value = '';

  const url = `/api/chat?cid=${encodeURIComponent(cid)}&q=${encodeURIComponent(q)}`;
  const es = new EventSource(url);

  let assistantDiv = document.createElement('div');
  assistantDiv.className = 'msg assistant';
  assistantDiv.textContent = '';
  messagesEl.appendChild(assistantDiv);

  es.addEventListener('status', (ev) => {
    const data = JSON.parse(ev.data);
    if (traceEl.children.length === 0) addTrace(`Сесія: ${data.cid}`);
  });

  es.addEventListener('trace', (ev) => {
    const data = JSON.parse(ev.data);
    addTrace(data.message || 'trace');
  });

  es.addEventListener('tool_start', (ev) => {
    const data = JSON.parse(ev.data);
    addTrace(`🔧 ${data.name} → ${data.input}`);
  });

  es.addEventListener('tool_result', (ev) => {
    const data = JSON.parse(ev.data);
    addTrace(`✅ ${data.name} = ${data.output}`);
  });

  es.addEventListener('tool_error', (ev) => {
    const data = JSON.parse(ev.data);
    addTrace(`⛔ ${data.name}: ${data.error}`);
  });

  es.addEventListener('token', (ev) => {
    assistantDiv.textContent += ev.data;
    messagesEl.scrollTop = messagesEl.scrollHeight;
  });

  es.addEventListener('error', () => {
    addTrace('Помилка з’єднання');
    es.close();
  });

  es.addEventListener('done', () => {
    addTrace('Готово ✅');
    es.close();
  });
});
