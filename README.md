# LinguaBridge — Language Translation Tool

A full-stack Language Translation web application built with Node.js (backend REST API + static file server) and HTML/CSS/JavaScript (responsive dual-pane frontend).

## Features

- **Source & Target Language Selection**: 38+ languages including native script names, automatic RTL layout (`Arabic`, `Hebrew`, `Urdu`, `Persian`), quick-select pills, and **Auto-Detect** source language.
- **Multi-Provider Backend API (`src/translator.js`)**:
  - **Google Cloud Translation API v2** (via `GOOGLE_TRANSLATE_API_KEY`)
  - **Microsoft Translator Text API v3** (via `AZURE_TRANSLATOR_KEY` & `AZURE_TRANSLATOR_REGION`)
  - **Zero-config Live Translation**: Uses Google Translate GTX with automatic fallback to MyMemory Translation API so the app works immediately without API keys.
- **Usability Enhancements**:
  - One-click **Copy Translation** & **Copy Source** with visual feedback
  - **Text-to-Speech (Listen)** for both source and translated text via Web Speech API with speech speed control (`0.8x`, `1.0x`, `1.2x`)
  - **Voice Dictation (Speech-to-Text)** in supported browsers
  - **Swap Languages (`⇄`)** that also swaps translated text back into the source pane
  - **Auto-translate** debounced typing mode or manual `Ctrl+Enter`
  - **Translation History** persisted in `localStorage`
  - **Light & Dark Themes**

## Getting Started

### Prerequisites

- Node.js 20+ (tested on Node.js v24)

### Run Locally

```bash
npm start
```

Open `http://127.0.0.1:3000` in your browser.

### Configure Official Translation APIs (Optional)

Copy `.env.example` to `.env` and add your API key(s):

```env
GOOGLE_TRANSLATE_API_KEY=your_google_cloud_api_key
AZURE_TRANSLATOR_KEY=your_azure_translator_key
AZURE_TRANSLATOR_REGION=global
```

When configured, `TRANSLATION_PROVIDER=auto` automatically prioritizes your official Google Cloud or Microsoft Translator key.

## API Endpoints

- `GET /api/health` — Backend status and configured translation providers
- `GET /api/languages` — Supported languages catalog
- `POST /api/translate` — Translates `{ text, source, target, provider }`
- `POST /api/detect` — Detects language of `{ text }`

## Running Tests

```bash
npm test
```
