/**
 * Supported language catalog shared by the backend validation layer and frontend UI.
 * Each entry includes ISO code, English name, native name, RTL flag, and BCP-47 speech locale.
 */
export const LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', rtl: false, speechCode: 'en-US' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', rtl: false, speechCode: 'es-ES' },
  { code: 'fr', name: 'French', nativeName: 'Français', rtl: false, speechCode: 'fr-FR' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', rtl: false, speechCode: 'de-DE' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano', rtl: false, speechCode: 'it-IT' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português', rtl: false, speechCode: 'pt-PT' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands', rtl: false, speechCode: 'nl-NL' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', rtl: false, speechCode: 'ru-RU' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', rtl: false, speechCode: 'ja-JP' },
  { code: 'ko', name: 'Korean', nativeName: '한국어', rtl: false, speechCode: 'ko-KR' },
  { code: 'zh-CN', name: 'Chinese (Simplified)', nativeName: '简体中文', rtl: false, speechCode: 'zh-CN' },
  { code: 'zh-TW', name: 'Chinese (Traditional)', nativeName: '繁體中文', rtl: false, speechCode: 'zh-TW' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', rtl: true, speechCode: 'ar-SA' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', rtl: false, speechCode: 'hi-IN' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', rtl: false, speechCode: 'ta-IN' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', rtl: false, speechCode: 'te-IN' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', rtl: false, speechCode: 'bn-IN' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', rtl: false, speechCode: 'mr-IN' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', rtl: true, speechCode: 'ur-PK' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', rtl: false, speechCode: 'tr-TR' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt', rtl: false, speechCode: 'vi-VN' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย', rtl: false, speechCode: 'th-TH' },
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia', rtl: false, speechCode: 'id-ID' },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu', rtl: false, speechCode: 'ms-MY' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski', rtl: false, speechCode: 'pl-PL' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська', rtl: false, speechCode: 'uk-UA' },
  { code: 'cs', name: 'Czech', nativeName: 'Čeština', rtl: false, speechCode: 'cs-CZ' },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska', rtl: false, speechCode: 'sv-SE' },
  { code: 'da', name: 'Danish', nativeName: 'Dansk', rtl: false, speechCode: 'da-DK' },
  { code: 'fi', name: 'Finnish', nativeName: 'Suomi', rtl: false, speechCode: 'fi-FI' },
  { code: 'no', name: 'Norwegian', nativeName: 'Norsk', rtl: false, speechCode: 'nb-NO' },
  { code: 'el', name: 'Greek', nativeName: 'Ελληνικά', rtl: false, speechCode: 'el-GR' },
  { code: 'he', name: 'Hebrew', nativeName: 'עברית', rtl: true, speechCode: 'he-IL' },
  { code: 'fa', name: 'Persian', nativeName: 'فارسی', rtl: true, speechCode: 'fa-IR' },
  { code: 'ro', name: 'Romanian', nativeName: 'Română', rtl: false, speechCode: 'ro-RO' },
  { code: 'hu', name: 'Hungarian', nativeName: 'Magyar', rtl: false, speechCode: 'hu-HU' },
  { code: 'sw', name: 'Swahili', nativeName: 'Kiswahili', rtl: false, speechCode: 'sw-KE' },
  { code: 'fil', name: 'Filipino', nativeName: 'Filipino', rtl: false, speechCode: 'fil-PH' },
];

export const LANGUAGE_MAP = new Map(LANGUAGES.map((lang) => [lang.code, lang]));

/**
 * Normalizes provider-specific language codes (e.g., zh-Hans -> zh-CN, iw -> he)
 * back to our canonical catalog code when possible.
 * @param {string | null | undefined} code
 * @returns {string | null}
 */
export function normalizeLanguageCode(code) {
  if (!code || typeof code !== 'string') return null;
  const trimmed = code.trim();
  if (LANGUAGE_MAP.has(trimmed)) return trimmed;

  const aliases = {
    'zh-Hans': 'zh-CN',
    'zh-Hant': 'zh-TW',
    zh: 'zh-CN',
    iw: 'he',
    nb: 'no',
    tl: 'fil',
  };

  if (aliases[trimmed]) return aliases[trimmed];

  const base = trimmed.split('-')[0].toLowerCase();
  if (LANGUAGE_MAP.has(base)) return base;
  return trimmed;
}

/**
 * Maps canonical language code to Microsoft Translator API language code.
 * @param {string} code
 * @returns {string}
 */
export function toMicrosoftLanguageCode(code) {
  const map = {
    'zh-CN': 'zh-Hans',
    'zh-TW': 'zh-Hant',
    no: 'nb',
  };
  return map[code] || code;
}

/**
 * Validates whether a language code is supported for translation.
 * @param {string} code
 * @param {{ allowAuto?: boolean }} [options]
 * @returns {boolean}
 */
export function isSupportedLanguage(code, { allowAuto = false } = {}) {
  if (allowAuto && code === 'auto') return true;
  return LANGUAGE_MAP.has(code);
}
