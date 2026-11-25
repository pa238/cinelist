const languages = ['en', 'cs', 'de', 'fr'];
const languageNames = { en: 'English', cs: 'Čeština', de: 'Deutsch', fr: 'Français' };
const storageKey = 'cinelist-ui-language';
const translatedAttributes = {
  'aria-label': 'data-i18n-label',
  title: 'data-i18n-title',
  placeholder: 'data-i18n-placeholder',
  content: 'data-i18n-content'
};

export function detectLanguage(browserLanguage) {
  return /^cs(?:-|$)/i.test(browserLanguage ?? '') ? 'cs' : 'en';
}

export function createI18n(messages) {
  let preference;
  try { preference = localStorage.getItem(storageKey); } catch {}
  let language = languages.includes(preference) ? preference : detectLanguage(globalThis.navigator?.language);
  let intl;

  function setFormatters() {
    intl = {
      number: new Intl.NumberFormat(language),
      decimal: new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
      percent: new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 }),
      decimalPercent: new Intl.NumberFormat(language, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }),
      hour: new Intl.NumberFormat(language, { style: 'unit', unit: 'hour', unitDisplay: 'short' }),
      minute: new Intl.NumberFormat(language, { style: 'unit', unit: 'minute', unitDisplay: 'short' }),
      dateTime: new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }),
      date: new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }),
      list: new Intl.ListFormat(language, { type: 'unit' }),
      collator: new Intl.Collator(language),
      plural: new Intl.PluralRules(language),
      languageNames: new Intl.DisplayNames(language, { type: 'language', fallback: 'none' }),
      regionNames: new Intl.DisplayNames(language, { type: 'region', fallback: 'none' })
    };
  }

  function t(key, values) {
    const row = Object.hasOwn(messages, key) ? messages[key] : null;
    const index = languages.indexOf(language);
    const translation = row?.[index] ?? row?.[0];
    const template = typeof translation === 'object'
      ? translation[intl.plural.select(values?.count)] ?? translation.other
      : translation;
    if (!values || !template) return template ?? key;
    return template.replace(/\{(\w+)\}/g, (match, name) =>
      Object.hasOwn(values, name) ? (typeof values[name] === 'number' ? intl.number.format(values[name]) : values[name]) : match
    );
  }

  function setText(element, key) {
    if (key) element.dataset.i18n = key;
    else delete element.dataset.i18n;
    element.textContent = key ? t(key) : '';
  }

  function apply() {
    document.documentElement.lang = language;
    for (const element of document.querySelectorAll('[data-i18n]')) {
      element.textContent = t(element.dataset.i18n);
    }
    for (const [attribute, marker] of Object.entries(translatedAttributes)) {
      for (const element of document.querySelectorAll(`[${marker}]`)) {
        element.setAttribute(attribute, t(element.getAttribute(marker)));
      }
    }
    for (const select of document.querySelectorAll('[data-language-select]')) select.value = language;
  }

  function init(onChange) {
    for (const select of document.querySelectorAll('[data-language-select]')) {
      for (const code of languages) {
        const option = new Option(languageNames[code], code);
        option.lang = code;
        select.add(option);
      }
      select.addEventListener('change', () => {
        if (!languages.includes(select.value) || select.value === language) return;
        language = select.value;
        try { localStorage.setItem(storageKey, language); } catch {}
        setFormatters();
        apply();
        onChange();
      });
    }
    apply();
  }

  setFormatters();
  return {
    get language() { return language; },
    get intl() { return intl; },
    t, setText, init,
    duration(minutes, includeHours = false) {
      if (!Number.isFinite(minutes) || minutes <= 0) return '—';
      const rounded = Math.round(minutes);
      const hours = Math.floor(rounded / 60);
      const rest = rounded % 60;
      if (includeHours) return `${intl.hour.format(hours)} ${intl.minute.format(rest)}`;
      if (!hours) return intl.minute.format(rest);
      return rest ? `${intl.hour.format(hours)} ${intl.minute.format(rest)}` : intl.hour.format(hours);
    }
  };
}
