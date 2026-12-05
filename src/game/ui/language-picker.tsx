import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { languageName, LANGUAGES, setLanguage } from '../i18n';
import { FONT } from './text';

/**
 * Picks the language of the game's text, among the catalogs there are (the
 * languages of the CDs the strings were extracted from). Remake chrome, not
 * part of the original menu: drawn like the disclaimer under the menu art.
 * The pick is remembered for next time.
 */
export function LanguagePicker({ style }: { style?: CSSProperties }) {
  const { i18n } = useTranslation();
  if (LANGUAGES.length < 2) return null;
  const current = i18n.resolvedLanguage;
  return (
    <div
      data-testid="language-picker"
      role="radiogroup"
      aria-label="Language"
      style={{
        display: 'flex',
        gap: 2,
        fontFamily: FONT,
        fontSize: 9,
        lineHeight: '12px',
        padding: '1px 3px',
        background: '#000000c0',
        border: '1px solid #c8a050',
        borderRadius: 3,
        ...style,
      }}
    >
      {LANGUAGES.map((lang) => {
        const on = lang === current;
        return (
          <span
            key={lang}
            role="radio"
            aria-checked={on}
            lang={lang}
            data-testid={`language-${lang}`}
            onClick={() => void setLanguage(lang, { remember: true })}
            style={{
              padding: '0 3px',
              cursor: 'pointer',
              color: on ? '#ffe6a0' : '#a08860',
              textDecoration: on ? 'underline' : undefined,
            }}
          >
            {languageName(lang)}
          </span>
        );
      })}
    </div>
  );
}
