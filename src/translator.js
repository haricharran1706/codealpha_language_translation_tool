import {
  isSupportedLanguage,
  normalizeLanguageCode,
  toMicrosoftLanguageCode,
} from './languages.js';

export const PROVIDER_LABELS = {
  'google-cloud': 'Google Cloud Translation API',
  microsoft: 'Microsoft Translator API',
  'google-web': 'Google Translate',
  mymemory: 'MyMemory Translation API',
  passthrough: 'Same Language',
};

export class TranslationError extends Error {
  /**
   * @param {string} message
   * @param {number} [statusCode=500]
   * @param {string} [code='TRANSLATION_ERROR']
   */
  constructor(message, statusCode = 500, code = 'TRANSLATION_ERROR') {
    super(message);
    this.name = 'TranslationError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

/**
 * Validates incoming translation request parameters.
 */
export function validateTranslationInput({ text, source = 'auto', target }, maxTextLength = 5000) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new TranslationError('Please enter text to translate.', 400, 'EMPTY_TEXT');
  }
  if (text.length > maxTextLength) {
    throw new TranslationError(
      `Text exceeds the maximum length of ${maxTextLength} characters.`,
      400,
      'TEXT_TOO_LONG'
    );
  }
  if (!isSupportedLanguage(source, { allowAuto: true })) {
    throw new TranslationError(`Unsupported source language: ${source}`, 400, 'INVALID_SOURCE');
  }
  if (!target || !isSupportedLanguage(target, { allowAuto: false })) {
    throw new TranslationError(`Unsupported target language: ${target}`, 400, 'INVALID_TARGET');
  }

  return {
    text,
    source,
    target,
  };
}

/**
 * Translates text via Google Cloud Translation API v2.
 */
async function translateWithGoogleCloud({ text, source, target, config, fetchImpl }) {
  if (!config.googleApiKey) {
    throw new TranslationError(
      'Google Cloud Translation API key is not configured on the server.',
      400,
      'MISSING_GOOGLE_KEY'
    );
  }

  const url = `https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(
    config.googleApiKey
  )}`;
  const body = {
    q: text,
    target,
    format: 'text',
  };
  if (source !== 'auto') {
    body.source = source;
  }

  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const apiMsg = payload?.error?.message || `Google Translate API returned HTTP ${response.status}`;
    throw new TranslationError(apiMsg, 502, 'UPSTREAM_GOOGLE_ERROR');
  }

  const item = payload?.data?.translations?.[0];
  if (!item || typeof item.translatedText !== 'string') {
    throw new TranslationError('Unexpected response from Google Cloud Translation API.', 502);
  }

  return {
    translatedText: item.translatedText,
    detectedSourceLanguage:
      source === 'auto'
        ? normalizeLanguageCode(item.detectedSourceLanguage)
        : source,
    provider: 'google-cloud',
  };
}

/**
 * Translates text via Microsoft Translator Text API v3.
 */
async function translateWithMicrosoft({ text, source, target, config, fetchImpl }) {
  if (!config.azureKey) {
    throw new TranslationError(
      'Microsoft Translator API key is not configured on the server.',
      400,
      'MISSING_AZURE_KEY'
    );
  }

  const params = new URLSearchParams({
    'api-version': '3.0',
    to: toMicrosoftLanguageCode(target),
  });
  if (source !== 'auto') {
    params.set('from', toMicrosoftLanguageCode(source));
  }

  const url = `${config.azureEndpoint}/translate?${params.toString()}`;
  const headers = {
    'Ocp-Apim-Subscription-Key': config.azureKey,
    'Content-Type': 'application/json',
  };
  if (config.azureRegion) {
    headers['Ocp-Apim-Subscription-Region'] = config.azureRegion;
  }

  const response = await fetchImpl(url, {
    method: 'POST',
    headers,
    body: JSON.stringify([{ Text: text }]),
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const apiMsg =
      payload?.error?.message || `Microsoft Translator API returned HTTP ${response.status}`;
    throw new TranslationError(apiMsg, 502, 'UPSTREAM_MICROSOFT_ERROR');
  }

  const entry = Array.isArray(payload) ? payload[0] : null;
  const translatedText = entry?.translations?.[0]?.text;
  if (typeof translatedText !== 'string') {
    throw new TranslationError('Unexpected response from Microsoft Translator API.', 502);
  }

  const detected = entry?.detectedLanguage?.language;
  return {
    translatedText,
    detectedSourceLanguage: source === 'auto' ? normalizeLanguageCode(detected) : source,
    confidence: entry?.detectedLanguage?.score ?? null,
    provider: 'microsoft',
  };
}

/**
 * Translates text via Google Translate's public GTX endpoint (zero-config fallback).
 */
async function translateWithGoogleWeb({ text, source, target, config, fetchImpl }) {
  const params = new URLSearchParams({
    client: 'gtx',
    sl: source,
    tl: target,
    dt: 't',
    q: text,
  });

  const url = `https://translate.googleapis.com/translate_a/single?${params.toString()}`;
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });

  if (!response.ok) {
    throw new TranslationError(
      `Google Translate returned HTTP ${response.status}`,
      502,
      'UPSTREAM_GOOGLE_WEB_ERROR'
    );
  }

  const payload = await response.json().catch(() => null);
  if (!Array.isArray(payload) || !Array.isArray(payload[0])) {
    throw new TranslationError('Unexpected response from Google Translate.', 502);
  }

  const translatedText = payload[0]
    .map((segment) => (Array.isArray(segment) && typeof segment[0] === 'string' ? segment[0] : ''))
    .join('');

  const detected = typeof payload[2] === 'string' ? normalizeLanguageCode(payload[2]) : null;
  const confidence = typeof payload[6] === 'number' ? payload[6] : null;

  return {
    translatedText,
    detectedSourceLanguage: source === 'auto' ? detected : source,
    confidence,
    provider: 'google-web',
  };
}

/**
 * Translates text via MyMemory Translation API (requires explicit source language).
 */
async function translateWithMyMemory({ text, source, target, config, fetchImpl }) {
  if (source === 'auto') {
    throw new TranslationError(
      'MyMemory requires a specific source language (Auto-Detect is not supported).',
      400,
      'MYMEMORY_NO_AUTO'
    );
  }

  const params = new URLSearchParams({
    q: text,
    langpair: `${source}|${target}`,
  });

  const url = `https://api.mymemory.translated.net/get?${params.toString()}`;
  const response = await fetchImpl(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.responseStatus !== 200) {
    const apiMsg =
      payload?.responseDetails || `MyMemory API returned HTTP ${response.status}`;
    throw new TranslationError(apiMsg, 502, 'UPSTREAM_MYMEMORY_ERROR');
  }

  const translatedText = payload?.responseData?.translatedText;
  if (typeof translatedText !== 'string') {
    throw new TranslationError('Unexpected response from MyMemory API.', 502);
  }

  return {
    translatedText,
    detectedSourceLanguage: source,
    provider: 'mymemory',
  };
}

const PROVIDER_HANDLERS = {
  'google-cloud': translateWithGoogleCloud,
  microsoft: translateWithMicrosoft,
  'google-web': translateWithGoogleWeb,
  mymemory: translateWithMyMemory,
};

/**
 * Resolves the ordered list of providers to try based on requested provider and server config.
 */
export function resolveProviderOrder(requestedProvider, config) {
  const provider = (requestedProvider || config.defaultProvider || 'auto').toLowerCase();

  if (provider !== 'auto') {
    if (!PROVIDER_HANDLERS[provider]) {
      throw new TranslationError(`Unsupported translation provider: ${provider}`, 400, 'INVALID_PROVIDER');
    }
    return [provider];
  }

  const order = [];
  if (config.googleApiKey) order.push('google-cloud');
  if (config.azureKey) order.push('microsoft');
  order.push('google-web', 'mymemory');
  return order;
}

/**
 * Executes translation using configured/selected providers with graceful fallback in 'auto' mode.
 */
export async function translateText({
  text,
  source = 'auto',
  target,
  provider = 'auto',
  config,
  fetchImpl = globalThis.fetch,
}) {
  const startedAt = Date.now();
  const validated = validateTranslationInput({ text, source, target }, config.maxTextLength);

  if (validated.source !== 'auto' && validated.source === validated.target) {
    return {
      translatedText: validated.text,
      sourceLanguage: validated.source,
      targetLanguage: validated.target,
      detectedSourceLanguage: validated.source,
      provider: 'passthrough',
      providerLabel: PROVIDER_LABELS.passthrough,
      durationMs: Date.now() - startedAt,
    };
  }

  const providersToTry = resolveProviderOrder(provider, config);
  let lastError = null;

  for (const candidate of providersToTry) {
    if (candidate === 'mymemory' && validated.source === 'auto' && providersToTry.length > 1) {
      continue;
    }
    try {
      const result = await PROVIDER_HANDLERS[candidate]({
        ...validated,
        config,
        fetchImpl,
      });

      return {
        translatedText: result.translatedText,
        sourceLanguage: validated.source,
        targetLanguage: validated.target,
        detectedSourceLanguage: result.detectedSourceLanguage ?? null,
        confidence: result.confidence ?? null,
        provider: result.provider,
        providerLabel: PROVIDER_LABELS[result.provider] || result.provider,
        durationMs: Date.now() - startedAt,
      };
    } catch (err) {
      lastError = err;
      // Only fall back automatically if caller selected 'auto' and another provider exists
      if (providersToTry.length === 1) {
        if (err instanceof TranslationError) throw err;
        throw new TranslationError(
          `Translation request failed: ${err?.message || 'Network error'}`,
          502,
          'UPSTREAM_NETWORK_ERROR'
        );
      }
    }
  }

  if (lastError instanceof TranslationError) {
    throw lastError;
  }
  throw new TranslationError(
    `All translation providers failed: ${lastError?.message || 'Network error'}`,
    502,
    'ALL_PROVIDERS_FAILED'
  );
}

/**
 * Detects the language of a text snippet using the active backend provider.
 */
export async function detectLanguage({ text, config, fetchImpl = globalThis.fetch }) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new TranslationError('Please provide text for language detection.', 400, 'EMPTY_TEXT');
  }

  const sample = text.slice(0, 500);
  const result = await translateText({
    text: sample,
    source: 'auto',
    target: 'en',
    provider: 'auto',
    config,
    fetchImpl,
  });

  return {
    detectedLanguage: result.detectedSourceLanguage,
    confidence: result.confidence ?? null,
    provider: result.provider,
    providerLabel: result.providerLabel,
  };
}
