import type { i18n } from "i18next";

import type { Locale } from "../domain/format.ts";

/** Login-page choice. The signed-in locale comes from the server. */
export const PRE_LOGIN_LOCALE_KEY = "moneta.locale";

/** First `pt*` or `en*` tag, otherwise European Portuguese. */
export function matchNavigator(languages: readonly string[]): Locale {
  for (const tag of languages) {
    const lower = tag.toLowerCase();
    if (lower.startsWith("pt")) {
      return "pt-PT";
    }
    if (lower.startsWith("en")) {
      return "en";
    }
  }
  return "pt-PT";
}

function storedLocale(storage: Storage): Locale | null {
  const value = storage.getItem(PRE_LOGIN_LOCALE_KEY);
  if (value === "pt-PT" || value === "en") {
    return value;
  }
  return null;
}

/** Stored login choice, otherwise the browser languages. */
export function readPreLoginLocale(storage: Storage, languages: readonly string[]): Locale {
  return storedLocale(storage) ?? matchNavigator(languages);
}

/** Remember the login-page language for the next visit. */
export function writePreLoginLocale(storage: Storage, locale: Locale): void {
  storage.setItem(PRE_LOGIN_LOCALE_KEY, locale);
}

/** Name the active language on the document. Each page sets its own title. */
export function applyDocumentLocale(instance: i18n): void {
  document.documentElement.lang = instance.language.toLowerCase().startsWith("en") ? "en" : "pt-PT";
}

/** Speak a language from here on. */
export async function showLocale(instance: i18n, locale: Locale): Promise<void> {
  await instance.changeLanguage(locale);
  applyDocumentLocale(instance);
}
