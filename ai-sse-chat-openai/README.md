# AI SSE Chat — OpenAI + Tools + Multi-turn

- SSE стрімінг токенів
- Проміжні кроки (trace) + tool-calling (calculator)
- Multi-turn історія за `cid` (у пам'яті)
- Опційна інтеграція з OpenAI (інакше — демо-режим)

## Запуск
```bash
npm install
# (опціонально) створіть .env і додайте OPENAI_API_KEY=...
npm start
# http://localhost:3000
```

### .env
```
OPENAI_API_KEY=Your_Codechat

OPENAI_MODEL=gpt-4o-mini
PORT=3000
```
