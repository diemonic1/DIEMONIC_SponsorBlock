/**
 * D!EMONIC: список каналов, к которым привязан профиль пропуска (страница настроек).
 * Заменяет текстовое поле апстрима. Привязки хранятся там же, где у апстрима (channelSkipProfileIDs),
 * названия каналов для показа — в diemonicChannelNames.
 */

import * as React from "react";
import Config, { ConfigurationID } from "../config";
import { isChannelID, resolveChannel } from "./channelResolver";

/** Каналы, название которых уже пробовали узнать на этой странице. */
const requestedNames = new Set<string>();

function saveName(key: string, name: string | null): void {
    if (!name || Config.local.diemonicChannelNames[key] === name) return;

    Config.local.diemonicChannelNames[key] = name;
    Config.forceLocalUpdate("diemonicChannelNames");
}

export function ProfileChannelsComponent({ configID }: { configID: ConfigurationID }): JSX.Element {
    const [input, setInput] = React.useState("");
    const [message, setMessage] = React.useState("");
    const [loading, setLoading] = React.useState(false);
    const [, forceUpdate] = React.useReducer((x: number) => x + 1, 0);

    const channels = Object.entries(Config.local.channelSkipProfileIDs)
        .filter(([, id]) => id === configID)
        .map(([key]) => ({ key, name: Config.local.diemonicChannelNames[key] ?? key }))
        .sort((a, b) => a.name.localeCompare(b.name));

    // Каналы могли добавить из всплывающего окна, пока открыты настройки
    React.useEffect(() => {
        const listener = () => forceUpdate();
        Config.configLocalListeners.push(listener);
        return () => {
            const index = Config.configLocalListeners.indexOf(listener);
            if (index !== -1) Config.configLocalListeners.splice(index, 1);
        };
    }, []);

    React.useEffect(() => {
        setInput("");
        setMessage("");
    }, [configID]);

    // Из всплывающего окна сохраняется только ID, поэтому название узнаём здесь
    const unnamed = channels.filter(({ key }) => isChannelID(key) && !Config.local.diemonicChannelNames[key])
        .map(({ key }) => key);
    React.useEffect(() => {
        void (async () => {
            for (const key of unnamed) {
                if (requestedNames.has(key)) continue;
                requestedNames.add(key);

                saveName(key, (await resolveChannel(key))?.name ?? null);
                forceUpdate();
            }
        })();
    }, [unnamed.join()]);

    const add = async () => {
        if (loading || !input.trim()) return;

        setLoading(true);
        setMessage("");
        const channel = await resolveChannel(input);
        setLoading(false);

        if (!channel) {
            setMessage(chrome.i18n.getMessage("diemonicChannelNotFound"));
            return;
        }

        const previousID = Config.local.channelSkipProfileIDs[channel.key];
        const previousProfile = previousID !== configID ? Config.local.skipProfiles[previousID] : null;

        saveName(channel.key, channel.name);
        Config.local.channelSkipProfileIDs[channel.key] = configID;
        Config.forceLocalUpdate("channelSkipProfileIDs");

        setInput("");
        if (previousProfile) {
            setMessage(`${chrome.i18n.getMessage("diemonicChannelMoved")} ${previousProfile.name}`);
        }
        forceUpdate();
    };

    const remove = (key: string) => {
        delete Config.local.channelSkipProfileIDs[key];
        Config.forceLocalUpdate("channelSkipProfileIDs");

        if (key in Config.local.diemonicChannelNames) {
            delete Config.local.diemonicChannelNames[key];
            Config.forceLocalUpdate("diemonicChannelNames");
        }
        requestedNames.delete(key);
        setMessage("");
        forceUpdate();
    };

    return (
        <div className="diemonicChannels">
            <label htmlFor="diemonicChannelInput">
                {chrome.i18n.getMessage("diemonicProfileChannels")}
            </label>

            <form className="diemonicChannelAdd"
                onSubmit={(e) => {
                    e.preventDefault();
                    void add();
                }}>
                <input
                    id="diemonicChannelInput"
                    className="option-text-box"
                    type="text"
                    value={input}
                    placeholder={chrome.i18n.getMessage("diemonicChannelPlaceholder")}
                    onChange={(e) => {
                        setInput(e.target.value);
                        setMessage("");
                    }}/>
                <button type="submit" className="option-button" disabled={loading}>
                    {loading ? "…" : chrome.i18n.getMessage("diemonicAddChannel")}
                </button>
            </form>

            <div className="diemonicChannelMessage" aria-live="polite">{message}</div>

            {channels.length === 0 ?
                <div className="small-description">{chrome.i18n.getMessage("diemonicNoChannels")}</div>
            :
                <ul>
                    {channels.map(({ key, name }) => (
                        <li key={key}>
                            {isChannelID(key) ?
                                <a href={`https://www.youtube.com/channel/${key}`} target="_blank" rel="noreferrer" title={key}>{name}</a>
                            :
                                <span>{name}</span>
                            }
                            <button type="button"
                                title={chrome.i18n.getMessage("diemonicRemoveChannel")}
                                aria-label={`${chrome.i18n.getMessage("diemonicRemoveChannel")}: ${name}`}
                                onClick={() => remove(key)}>
                                ×
                            </button>
                        </li>
                    ))}
                </ul>
            }
        </div>
    );
}
