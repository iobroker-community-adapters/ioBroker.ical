/** Time unit of the remaining time */
export type TimeUnit = 'day' | 'hour' | 'minute';

/**
 * Unit words per language. Most languages have [singular, plural].
 * Russian and Polish have [one, few, many] (e.g. 1 день, 2 дня, 5 дней).
 */
const UNITS: Record<string, Record<TimeUnit, string[]>> = {
    en: { day: ['day', 'days'], hour: ['hour', 'hours'], minute: ['minute', 'minutes'] },
    de: { day: ['Tag', 'Tage'], hour: ['Stunde', 'Stunden'], minute: ['Minute', 'Minuten'] },
    nl: { day: ['dag', 'dagen'], hour: ['uur', 'uren'], minute: ['minuut', 'minuten'] },
    it: { day: ['giorno', 'giorni'], hour: ['ora', 'ore'], minute: ['minuto', 'minuti'] },
    fr: { day: ['jour', 'jours'], hour: ['heure', 'heures'], minute: ['minute', 'minutes'] },
    es: { day: ['día', 'días'], hour: ['hora', 'horas'], minute: ['minuto', 'minutos'] },
    pt: { day: ['dia', 'dias'], hour: ['hora', 'horas'], minute: ['minuto', 'minutos'] },
    ru: { day: ['день', 'дня', 'дней'], hour: ['час', 'часа', 'часов'], minute: ['минута', 'минуты', 'минут'] },
    pl: { day: ['dzień', 'dni', 'dni'], hour: ['godzina', 'godziny', 'godzin'], minute: ['minuta', 'minuty', 'minut'] },
};

/**
 * Sentence per language for "<count> <unit> remaining".
 * en, de, nl and ru keep the exact output of earlier versions (including the leading space).
 */
const TEMPLATES: Record<string, (n: number, unit: string) => string> = {
    en: (n, unit) => ` ${n} ${unit} left`,
    de: (n, unit) => `Noch ${n} ${unit}`,
    nl: (n, unit) => `nog ${n} ${unit} over`,
    ru: (n, unit) => ` ${n} ${unit} осталось`,
    it: (n, unit) => `Ancora ${n} ${unit}`,
    fr: (n, unit) => `Encore ${n} ${unit}`,
    es: (n, unit) => `${Math.abs(n) === 1 ? 'Queda' : 'Quedan'} ${n} ${unit}`,
    pt: (n, unit) => `${Math.abs(n) === 1 ? 'Falta' : 'Faltam'} ${n} ${unit}`,
    pl: (n, unit) => `Jeszcze ${n} ${unit}`,
};

/**
 * Pick the grammatically correct unit word for a count.
 *
 * @param count number of days/hours/minutes
 * @param forms [singular, plural] or [one, few, many]
 * @param language language of the forms
 * @returns unit word
 */
function pickForm(count: number, forms: string[], language: string): string {
    const n = Math.abs(count);
    if (forms.length === 2) {
        return n === 1 ? forms[0] : forms[1];
    }
    const mod10 = n % 10;
    const mod100 = n % 100;
    // Russian uses the singular for 1, 21, 31, ... (not 11), Polish only for 1
    const isOne = language === 'ru' ? mod10 === 1 && mod100 !== 11 : n === 1;
    if (isOne) {
        return forms[0];
    }
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
        return forms[1];
    }
    return forms[2];
}

/**
 * Text for the remaining time of an event that has already started, e.g. "Noch 3 Tage".
 *
 * @param count number of units
 * @param unit time unit
 * @param language configured language, falls back to English
 * @returns localized text
 */
export function formatTimeLeft(count: number, unit: TimeUnit, language: string): string {
    const lang = UNITS[language] ? language : 'en';
    return TEMPLATES[lang](count, pickForm(count, UNITS[lang][unit], lang));
}
