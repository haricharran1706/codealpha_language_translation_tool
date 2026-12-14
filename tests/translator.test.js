import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectLanguage,
  resolveProviderOrder,
  translateText,
  TranslationError,
  validateTranslationInput,
} from '../src/translator.js';
import { normalizeLanguageCode, toMicrosoftLanguageCode } from '../src/languages.js';

const baseConfig = {
  defaultProvider: 'auto',
  googleApiKey: '',
  azureKey: '',
  azureRegion: 'global',
  azureEndpoint: 'https://api.cognitive.microsofttranslator.com',
  maxTextLength: 5000,
  requestTimeoutMs: 5000,
};

describe('Language code helpers', () => {
  it('normalizes provider aliases to canonical catalog codes', () => {
    assert.equal(normalizeLanguageCode('zh-Hans'), 'zh-CN');
    assert.equal(normalizeLanguageCode('zh-Hant'), 'zh-TW');
    assert.equal(normalizeLanguageCode('iw'), 'he');
    assert.equal(normalizeLanguageCode('en-US'), 'en');
    assert.equal(toMicrosoftLanguageCode('zh-CN'), 'zh-Hans');
    assert.equal(toMicrosoftLanguageCode('no'), 'nb');
  });
});

describe('Input validation & provider resolution', () => {
  it('rejects empty text, overly long text, and invalid language codes', () => {
    assert.throws(
      () => validateTranslationInput({ text: '   ', source: 'en', target: 'es' }, 5000),
      (err) => err instanceof TranslationError && err.statusCode === 400
    );

    assert.throws(
      () => validateTranslationInput({ text: 'a'.repeat(5001), source: 'en', target: 'es' }, 5000),
      (err) => err instanceof TranslationError && err.code === 'TEXT_TOO_LONG'
    );

    assert.throws(
      () => validateTranslationInput({ text: 'hello', source: 'xx', target: 'es' }, 5000),
      (err) => err instanceof TranslationError && err.code === 'INVALID_SOURCE'
    );

    assert.throws(
      () => validateTranslationInput({ text: 'hello', source: 'en', target: 'auto' }, 5000),
      (err) => err instanceof TranslationError && err.code === 'INVALID_TARGET'
    );
  });

  it('orders providers based on configured API keys', () => {
    assert.deepEqual(resolveProviderOrder('auto', baseConfig), ['google-web', 'mymemory']);
    assert.deepEqual(
      resolveProviderOrder('auto', { ...baseConfig, googleApiKey: 'g-key' }),
      ['google-cloud', 'google-web', 'mymemory']
    );
    assert.deepEqual(
      resolveProviderOrder('auto', { ...baseConfig, azureKey: 'az-key' }),
      ['microsoft', 'google-web', 'mymemory']
    );
  });
});

describe('translateText providers', () => {
  it('short-circuits when source and target languages match', async () => {
    let called = false;
    const result = await translateText({
      text: 'Hello world',
      source: 'en',
      target: 'en',
      config: baseConfig,
      fetchImpl: async () => {
        called = true;
        throw new Error('Should not fetch');
      },
    });

    assert.equal(called, false);
    assert.equal(result.translatedText, 'Hello world');
    assert.equal(result.provider, 'passthrough');
  });

  it('translates using Google Cloud Translation API v2 when configured', async () => {
    let capturedUrl = '';
    let capturedBody = null;

    const mockFetch = async (url, init) => {
      capturedUrl = url;
      capturedBody = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          data: {
            translations: [
              { translatedText: 'Hola mundo', detectedSourceLanguage: 'en' },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const result = await translateText({
      text: 'Hello world',
      source: 'auto',
      target: 'es',
      config: { ...baseConfig, googleApiKey: 'test-google-key' },
      fetchImpl: mockFetch,
    });

    assert.ok(capturedUrl.includes('translation.googleapis.com/language/translate/v2'));
    assert.equal(capturedBody.target, 'es');
    assert.equal(result.translatedText, 'Hola mundo');
    assert.equal(result.detectedSourceLanguage, 'en');
    assert.equal(result.provider, 'google-cloud');
  });

  it('translates using Microsoft Translator Text API v3 when configured', async () => {
    let capturedHeaders = null;
    let capturedUrl = '';

    const mockFetch = async (url, init) => {
      capturedUrl = url;
      capturedHeaders = init.headers;
      return new Response(
        JSON.stringify([
          {
            detectedLanguage: { language: 'en', score: 0.99 },
            translations: [{ text: 'Bonjour le monde', to: 'fr' }],
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const result = await translateText({
      text: 'Hello world',
      source: 'auto',
      target: 'fr',
      provider: 'microsoft',
      config: { ...baseConfig, azureKey: 'test-azure-key', azureRegion: 'eastus' },
      fetchImpl: mockFetch,
    });

    assert.ok(capturedUrl.includes('/translate?api-version=3.0&to=fr'));
    assert.equal(capturedHeaders['Ocp-Apim-Subscription-Key'], 'test-azure-key');
    assert.equal(capturedHeaders['Ocp-Apim-Subscription-Region'], 'eastus');
    assert.equal(result.translatedText, 'Bonjour le monde');
    assert.equal(result.detectedSourceLanguage, 'en');
    assert.equal(result.confidence, 0.99);
    assert.equal(result.provider, 'microsoft');
  });

  it('falls back to MyMemory when Google Web GTX fails and source is explicit', async () => {
    let callCount = 0;
    const mockFetch = async (url) => {
      callCount += 1;
      if (url.includes('translate.googleapis.com')) {
        return new Response('Rate limited', { status: 429 });
      }
      if (url.includes('api.mymemory.translated.net')) {
        return new Response(
          JSON.stringify({
            responseStatus: 200,
            responseData: { translatedText: 'Hallo Welt' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const result = await translateText({
      text: 'Hello world',
      source: 'en',
      target: 'de',
      config: baseConfig,
      fetchImpl: mockFetch,
    });

    assert.equal(callCount, 2);
    assert.equal(result.translatedText, 'Hallo Welt');
    assert.equal(result.provider, 'mymemory');
  });

  it('detects language via detectLanguage helper', async () => {
    const mockFetch = async () =>
      new Response(JSON.stringify([[['Good morning', 'Buenos días']], null, 'es', null, null, null, 0.97]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });

    const detected = await detectLanguage({
      text: 'Buenos días',
      config: baseConfig,
      fetchImpl: mockFetch,
    });

    assert.equal(detected.detectedLanguage, 'es');
    assert.equal(detected.confidence, 0.97);
  });
});
