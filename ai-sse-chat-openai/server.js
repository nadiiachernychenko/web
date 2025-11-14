// server.js
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
dotenv.config();

let OpenAIClient = null;
let openai = null;
if (process.env.OPENAI_API_KEY) {
  try {
    const mod = await import('openai');
    OpenAIClient = mod.default;
    openai = new OpenAIClient({ apiKey: process.env.OPENAI_API_KEY });
    console.log('OpenAI integration enabled.');
  } catch (e) {
    console.warn('Failed to init OpenAI SDK. Falling back to demo mode.', e?.message || e);
  }
}

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Sessions (multi-turn)
const sessions = new Map();
function getSession(cid) { if (!sessions.has(cid)) sessions.set(cid, []); return sessions.get(cid); }
function pushMessage(cid, msg) { const arr = getSession(cid); arr.push(msg); if (arr.length > 20) arr.splice(0, arr.length - 20); }

function sseHeaders(res) {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
}
function send(res, event, data) {
  const payload = typeof data === 'string' ? data : JSON.stringify(data);
  res.write(`event: ${event}\n`);
  res.write(`data: ${payload}\n\n`);
}

function safeCalc(expression) {
  if (!/^[-+*/().\d\s]+$/.test(expression)) throw new Error('Неприпустимі символи у виразі');
  // eslint-disable-next-line no-new-func
  const fn = new Function(`return (${expression})`);
  const result = fn();
  if (!Number.isFinite(result)) throw new Error('Результат не є скінченним числом');
  return result;
}
function maybeCallTool(userQuery) {
  const expr = userQuery.match(/[\d\s()+\-*/.]+/g)?.join(' ').trim();
  if (expr && /[\d)]\s*[+\-*/]/.test(expr)) return { name: 'calculator', input: expr };
  return null;
}

async function* fakeLLMStream(answerText) {
  const chunks = answerText.match(/.{1,8}/g) || [answerText];
  for (const ch of chunks) {
    await new Promise(r => setTimeout(r, 20));
    yield ch;
  }
}

async function* openAIStream(messages) {
  const resp = await openai.chat.completions.create({
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    messages,
    stream: true,
  });
  for await (const part of resp) {
    const delta = part.choices?.[0]?.delta?.content;
    if (delta) yield delta;
  }
}

app.get('/api/chat', async (req, res) => {
  const q = String(req.query.q || '');
  const cid = String(req.query.cid || 'default');
  sseHeaders(res);
  const clientClosed = () => res.writableEnded || req.aborted;

  try {
    send(res, 'status', { state: 'started', ts: Date.now(), cid });
    send(res, 'trace', { kind: 'analysis', message: 'Аналізую запит…' });

    const tool = maybeCallTool(q);
    let toolResult = null;
    let toolErrorMsg = null;
    if (tool) {
      send(res, 'tool_start', { name: tool.name, input: tool.input });
      try {
        if (tool.name === 'calculator') toolResult = safeCalc(tool.input);
        send(res, 'tool_result', { name: tool.name, output: String(toolResult) });
      } catch (e) {
        toolErrorMsg = e.message || String(e);
        send(res, 'tool_error', { name: tool.name, error: toolErrorMsg });
      }
    }

    const history = getSession(cid);
    pushMessage(cid, { role: 'user', content: q });

    const system = {
      role: 'system',
      content: 'Ти корисний асистент у вигляді чату. Коротко і по суті. ' +
               'Не розкривай приватні ланцюжки міркувань, але пояснюй кроки на вимогу користувача. ' +
               'Якщо є результат інструмента, включи його у відповідь.',
    };

    let toolContext = null;
    if (tool && toolResult !== null) {
      toolContext = { role: 'system', content: `Результат інструмента "${tool.name}": ${toolResult}` };
    } else if (tool && toolErrorMsg) {
      toolContext = { role: 'system', content: `Інструмент "${tool.name}" завершився помилкою: ${toolErrorMsg}` };
    }

    send(res, 'trace', { kind: 'plan', message: 'Формую підсумкову відповідь…' });

    const messages = [system, ...(toolContext ? [toolContext] : []), ...history];
    let finalTextCollected = '';

    if (openai) {
      for await (const tok of openAIStream(messages)) {
        if (clientClosed()) return;
        finalTextCollected += tok;
        send(res, 'token', tok);
      }
    } else {
      let text = `Відповідь для: "${q}".\n`;
      if (tool && toolResult !== null) {
        text += `Задіяв інструмент "${tool.name}" і отримав результат: ${toolResult}. ` +
                'Пояснення: вираз обчислено локально.\n';
      } else if (tool && toolErrorMsg) {
        text += `Спроба інструмента "${tool.name}" не вдалася: ${toolErrorMsg}. ` +
                'Пояснення: наприклад, ділення на нуль не має скінченного значення.\n';
      } else {
        text += 'План: коротке пояснення, приклад і наступні кроки.\n';
      }
      for await (const tok of fakeLLMStream(text)) {
        if (clientClosed()) return;
        finalTextCollected += tok;
        send(res, 'token', tok);
      }
    }

    pushMessage(cid, { role: 'assistant', content: finalTextCollected });

    send(res, 'done', { ok: true, ts: Date.now() });
    res.end();
  } catch (err) {
    try {
      send(res, 'error', { message: err?.message || String(err) });
    } finally {
      res.end();
    }
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`SSE AI chat server running on http://localhost:${PORT}`);
});
