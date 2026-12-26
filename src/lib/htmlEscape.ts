const HTML_ESCAPES: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
};

/**
 * Escape text from a calendar before it is inserted into HTML.
 *
 * Calendar texts come from external sources (shared or subscribed calendars),
 * so they must not be able to inject markup or scripts into data.html.
 *
 * @param text text to escape
 * @returns HTML-safe text
 */
export function escapeHtml(text: string | number | null | undefined): string {
    if (text === undefined || text === null) {
        return '';
    }
    return String(text).replace(/[&<>"']/g, char => HTML_ESCAPES[char]);
}

/**
 * Return a color value that is safe to use inside a style attribute.
 *
 * Allows color names, hex values and functions like rgb()/hsl(). Anything else
 * (e.g. quotes, semicolons or angle brackets from a calendar COLOR property)
 * is replaced by the fallback.
 *
 * @param color color from the calendar or the configuration
 * @param fallback value to use if the color is not safe
 * @returns safe color value
 */
export function safeCssColor(color: unknown, fallback = ''): string {
    if (typeof color !== 'string') {
        return fallback;
    }
    const value = color.trim();
    return /^[#a-zA-Z0-9(),.%\s-]{1,64}$/.test(value) ? value : fallback;
}
