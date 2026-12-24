/**
 * D!EMONIC: превращает то, что пользователь ввёл в настройках профиля (ссылка на канал или видео,
 * \@handle, ID канала, название), в ID канала и его название.
 *
 * Работает на странице настроек: запросы идут только на youtube.com (есть в host_permissions).
 */

const CHANNEL_ID = /^UC[a-zA-Z0-9_-]{22}$/;
const VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;

export type ChannelInput =
    { type: "channel"; path: string }
    | { type: "video"; videoID: string }
    | { type: "name"; name: string }
    | { type: "invalid" };

export interface ResolvedChannel {
    /** Ключ для channelSkipProfileIDs: ID канала либо (для ввода обычным текстом) точное название. */
    key: string;
    name: string | null;
}

export function isChannelID(value: string): boolean {
    return CHANNEL_ID.test(value);
}

export function parseChannelInput(input: string): ChannelInput {
    const text = input.trim();
    if (!text) return { type: "invalid" };
    if (isChannelID(text)) return { type: "channel", path: `/channel/${text}` };
    if (/^@[^\s/?#]+$/.test(text)) return { type: "channel", path: `/${text}` };

    if (/^(https?:\/\/)?([a-z0-9-]+\.)*(youtube\.com|youtu\.be)(\/|$)/i.test(text)) {
        let url: URL;
        try {
            url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
        } catch (e) {
            return { type: "invalid" };
        }

        const parts = url.pathname.split("/").filter((part) => part !== "");
        let videoID = url.searchParams.get("v");
        if (/(^|\.)youtu\.be$/i.test(url.hostname)) videoID = parts[0];
        else if (["shorts", "live", "embed"].includes(parts[0])) videoID = parts[1];
        if (videoID) return VIDEO_ID.test(videoID) ? { type: "video", videoID } : { type: "invalid" };

        if (parts[0]?.length > 1 && parts[0].startsWith("@")) return { type: "channel", path: `/${parts[0]}` };
        if (["channel", "c", "user"].includes(parts[0]) && parts[1]) {
            return { type: "channel", path: `/${parts[0]}/${parts[1]}` };
        }

        return { type: "invalid" };
    }

    if (/^https?:\/\//i.test(text)) return { type: "invalid" };
    return { type: "name", name: text };
}

async function fetchChannel(path: string): Promise<ResolvedChannel | null> {
    const response = await fetch(`https://www.youtube.com${path}`);
    if (!response.ok) return null;

    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const key = page.querySelector("link[rel=canonical]")?.getAttribute("href")?.match(/\/channel\/(UC[a-zA-Z0-9_-]{22})/)?.[1];
    if (!key) return null;

    return {
        key,
        name: page.querySelector("meta[property='og:title']")?.getAttribute("content") || null
    };
}

/** Возвращает null, если канал не найден или YouTube недоступен. */
export async function resolveChannel(input: string): Promise<ResolvedChannel | null> {
    const parsed = parseChannelInput(input);

    try {
        switch (parsed.type) {
            case "channel": {
                const channel = await fetchChannel(parsed.path);
                if (channel) return channel;
                break;
            }
            case "video": {
                const videoURL = encodeURIComponent(`https://www.youtube.com/watch?v=${parsed.videoID}`);
                const response = await fetch(`https://www.youtube.com/oembed?format=json&url=${videoURL}`);
                if (!response.ok) return null;

                const author = parseChannelInput((await response.json()).author_url ?? "");
                return author.type === "channel" ? await fetchChannel(author.path) : null;
            }
            case "name":
                return { key: parsed.name, name: null };
        }
    } catch (e) {
        console.error("[D!EMONIC SponsorBlock] Не удалось определить канал", e);
    }

    // ID известен и без ответа YouTube, не хватает только названия
    const id = parsed.type === "channel" ? parsed.path.replace("/channel/", "") : "";
    return isChannelID(id) ? { key: id, name: null } : null;
}
