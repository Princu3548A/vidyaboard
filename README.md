# VidyaBoard

An open-source, AI-powered interactive whiteboard and classroom platform built for structured, step-by-step learning (including CBSE Class 10 curriculum support, math rendering with KaTeX, PDF/image study material extraction, and live doubt resolution).

## Features

- **Interactive AI Whiteboard**: Step-by-step lesson rendering with math equations (`katex`), diagrams, and inline comprehension checks.
- **Curriculum & Topic Modes**: Built-in curriculum navigation (e.g., CBSE Class 10) alongside custom topic, PDF, and image-based lesson generation.
- **Live Doubt Resolution**: Ask follow-up questions mid-lesson and receive contextual explanations directly on the board.
- **Progress, Notes & History**: Track chapter progress, save study notes, and resume previous sessions.
- **Configurable AI Provider**: Bring your own AI provider configuration via the settings modal or server config.

## Tech Stack

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, KaTeX, Lucide Icons, Vite
- **Backend**: Express 5, Zod validation, Multer + `pdf-parse` for document uploads
- **Testing**: Vitest (unit tests) & Playwright (end-to-end tests)

## Getting Started

```bash
npm install
npm run dev
```

### Scripts

- `npm run dev` — Start both the Express API server and Vite dev server
- `npm run build` — Build the production frontend bundle
- `npm run typecheck` — Run TypeScript type checking
- `npm run test:unit` — Run Vitest unit tests
- `npm run test:e2e` — Run Playwright end-to-end tests

## License

MIT License — see [LICENSE](./LICENSE) for details.
