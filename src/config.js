import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Loads key=value pairs from a local .env file without overriding existing environment variables.
 * @param {string} envPath
 */
export function loadEnvFile(envPath = resolve(process.cwd(), '.env')) {
  if (!existsSync(envPath)) return;

  const content = readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

/**
 * Returns normalized runtime configuration from environment variables.
 */
export function getConfig() {
  return {
    port: Number(process.env.PORT || 3000),
    host: process.env.HOST || '127.0.0.1',
    defaultProvider: (process.env.TRANSLATION_PROVIDER || 'auto').toLowerCase(),
    googleApiKey: (process.env.GOOGLE_TRANSLATE_API_KEY || '').trim(),
    azureKey: (process.env.AZURE_TRANSLATOR_KEY || '').trim(),
    azureRegion: (process.env.AZURE_TRANSLATOR_REGION || 'global').trim(),
    azureEndpoint: (
      process.env.AZURE_TRANSLATOR_ENDPOINT || 'https://api.cognitive.microsofttranslator.com'
    ).replace(/\/+$/, ''),
    maxTextLength: 5000,
    requestTimeoutMs: 12000,
  };
}
