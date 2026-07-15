# CPidra 🚀

**Browser-based IDE for competitive programming** — Write, compile, test, and submit solutions to Codeforces directly from your browser.

![CPidra Screenshot](https://user-images.githubusercontent.com/placeholder/cpidra-screenshot.png)

## ✨ Features

- **Multi-file editor** — Tab-based code editor with Monaco (VS Code engine) for C++, Python, C, Java
- **Compile & run** — Compile and execute C++ (G++) and Python code directly in the browser via WebSocket
- **Sample test cases** — Auto-fetch sample test cases from Codeforces, AtCoder, and other CP sites
- **Code formatting** — Format C/C++ code with clang-format
- **Contest mode** — Connect to Codeforces contests, browse problems, view statements, and submit solutions
- **Verdict polling** — Automatically track submission status (Accepted, Wrong Answer, etc.)
- **Real-time interactive console** — Interactive stdin/stdout for running programs
- **Internationalization** — English UI with i18n support

## 🖥️ Quick Start

```bash
# Clone the repository
git clone https://github.com/oruj/cpidra.git
cd cpidra

# Install dependencies
npm install

# Install Playwright for contest integration (optional)
npm run playwright:install

# Start development server
npm run dev
```

Then open [http://localhost:5173](http://localhost:5173) in your browser.

## 🔧 Development

```bash
# Frontend + backend concurrently
npm run dev

# Backend only (port 3001)
npm run server:dev

# Frontend only (port 5173)
npm run client:dev

# TypeScript type check
npm run check

# Lint
npm run lint
```

## 🏗️ Architecture

```
├── api/                    # Express.js backend
│   ├── server.ts           # Server entry point + WebSocket
│   ├── app.ts              # Express app setup + middleware
│   ├── routes/             # API routes
│   │   ├── compileRun.ts   # Code compilation & execution
│   │   ├── contest.ts      # Contest & submission API
│   │   ├── format.ts       # Code formatting (clang-format)
│   │   ├── samples.ts      # Sample test case scraping
│   │   └── console.ts      # WebSocket interactive console
│   └── services/           # Backend services
│       ├── compile.ts      # Compiler runner (g++, python3)
│       ├── contestSubmit.ts # Platform adapters (Codeforces, Vjudge)
│       ├── sampleScraper.ts # Sample extraction from CP sites
│       └── urlFetcher.ts   # HTTP fetch utility
│
├── src/                    # React frontend
│   ├── components/ide/     # IDE UI components
│   │   ├── EditorPane.tsx  # Monaco code editor
│   │   ├── TerminalPane.tsx # Console/IO terminal
│   │   ├── ContestPane.tsx # Contest panel
│   │   └── ...
│   ├── stores/             # Zustand state management
│   ├── utils/              # API client utilities
│   └── i18n/               # Internationalization
│
├── package.json
└── vite.config.ts
```

## 🌐 Supported Platforms

| Platform | Problems | Submit | Status |
|----------|----------|--------|--------|
| Codeforces | ✅ | ✅ (Playwright) | ✅ |
| Vjudge | ✅ | ✅ | ✅ |
| AtCoder | ✅ (via scraper) | ❌ | ❌ |
| Other CP sites | ✅ (via scraper) | ❌ | ❌ |

## 🔌 API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/compile-run` | Compile and run code |
| POST | `/api/format` | Format C/C++ code |
| POST | `/api/samples` | Fetch sample test cases |
| POST | `/api/contest/problems` | Fetch contest problem list |
| POST | `/api/contest/submit` | Submit solution to contest |
| POST | `/api/contest/status` | Check submission verdict |
| POST | `/api/contest/verify` | Verify contest cookies |
| POST | `/api/contest/problem-statement` | Fetch problem statement |
| GET  | `/api/health` | Health check |

## 🔐 Contest Mode Setup

To use contest submission, you need Codeforces session cookies:

1. Open [codeforces.com](https://codeforces.com) and log in
2. Open DevTools (`F12`) → Application → Cookies → `codeforces.com`
3. Copy the `JSESSIONID` cookie value
4. Paste it in CPidra → Settings → Contest Cookies

> **Note:** Cloudflare may block automated submissions. The tool only passes the `JSESSIONID` cookie to Playwright (other cookies like `cf_clearance` are filtered out because they are TLS-fingerprint-bound). If submission fails, refresh your cookies and try again.

## 🚀 Deployment

```bash
# Install dependencies
npm install

# Install Playwright for contest features
npm run playwright:install

# Start the server (development)
npm run dev

# Build for production
npm run build

# Start production server (API + static files)
NODE_ENV=production node api/server.ts
```

> **Note:** Playwright contest features require a server with a Chromium browser installed. For production, ensure `node_modules` and `.playwright` are available on the server.

## 🧰 Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Monaco Editor, Zustand, Tailwind CSS
- **Backend:** Express.js, Playwright, Cheerio, WebSocket (ws)
- **Languages:** C++ (g++), Python 3, Java

## 🤝 Contributing

Contributions, issues, and feature requests are welcome! Feel free to open a PR or issue on GitHub.

## 📄 License

[MIT](LICENSE) © Oruj
