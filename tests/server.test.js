import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../server.js';

const testConfig = {
  port: 0,
  host: '127.0.0.1',
  defaultProvider: 'auto',
  googleApiKey: '',
  azureKey: '',
  azureRegion: 'global',
  azureEndpoint: 'https://api.cognitive.microsofttranslator.com',
  maxTextLength: 5000,
  requestTimeoutMs: 5000,
};

let activeServer = null;

async function startTestServer(fetchImpl) {
  activeServer = createAppServer({ config: testConfig, fetchImpl });
  await new Promise((resolve) => activeServer.listen(0, '127.0.0.1', resolve));
  const addr = activeServer.address();
  return `http://127.0.0.1:${addr.port}`;
}

afterEach(async () => {
  if (activeServer) {
    await new Promise((resolve) => activeServer.close(resolve));
    activeServer = null;
  }
});

describe('HTTP API & Static Server', () => {
  it('serves GET /api/health and GET /api/languages', async () => {
    const baseUrl = await startTestServer();

    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(health.maxTextLength, 5000);

    const langsRes = await fetch(`${baseUrl}/api/languages`);
    assert.equal(langsRes.status, 200);
    const langs = await langsRes.json();
    assert.ok(Array.isArray(langs.languages));
    assert.ok(langs.languages.some((l) => l.code === 'en'));
    assert.ok(langs.languages.some((l) => l.code === 'es'));
  });

  it('serves frontend HTML, CSS, and JS assets', async () => {
    const baseUrl = await startTestServer();

    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-type'), /text\/html/);
    const html = await htmlRes.text();
    assert.ok(html.includes('LinguaBridge'));

    const jsRes = await fetch(`${baseUrl}/app.js`);
    assert.equal(jsRes.status, 200);
    assert.match(jsRes.headers.get('content-type'), /javascript/);
  });

  it('handles POST /api/translate and returns 400 on invalid input', async () => {
    const mockFetch = async () =>
      new Response(JSON.stringify([[['Hola', 'Hello']], null, 'en', null, null, null, 0.99]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    const baseUrl = await startTestServer(mockFetch);

    const okRes = await fetch(`${baseUrl}/api/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello', source: 'auto', target: 'es' }),
    });
    assert.equal(okRes.status, 200);
    const okData = await okRes.json();
    assert.equal(okData.translatedText, 'Hola');
    assert.equal(okData.detectedSourceLanguage, 'en');

    const badRes = await fetch(`${baseUrl}/api/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: '', source: 'en', target: 'es' }),
    });
    assert.equal(badRes.status, 400);
    const badData = await badRes.json();
    assert.equal(badData.code, 'EMPTY_TEXT');
  });
});
