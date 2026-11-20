/* eslint-disable @typescript-eslint/no-var-requires */
/**
 * D!EMONIC: подмешивает строки из diemonic/locales.json в messages.json при копировании
 * public/_locales в dist (вызывается из webpack/webpack.common.js).
 * Сабмодуль public/_locales при этом не меняется, поэтому он обновляется из апстрима без конфликтов.
 */
const path = require("path");
const fs = require("fs");

const overrides = JSON.parse(fs.readFileSync(path.join(__dirname, "locales.json"), "utf8"));

/**
 * @param {Record<string, {message: string}>} messages распарсенный messages.json
 * @param {string} filePath путь к messages.json (из него берётся код языка)
 */
module.exports = function applyLocaleOverrides(messages, filePath) {
    const lang = path.basename(path.dirname(filePath));

    for (const strings of [overrides["*"], overrides[lang]]) {
        for (const [key, message] of Object.entries(strings ?? {})) {
            messages[key] = { ...messages[key], message };
        }
    }

    return messages;
};
