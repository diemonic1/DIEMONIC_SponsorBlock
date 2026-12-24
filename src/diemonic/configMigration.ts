/**
 * D!EMONIC: миграция сохранённых настроек.
 *
 * До появления опции «Автопропуск с задержкой» отсчёт запускался для всех категорий
 * с «Пропускать вручную». Чтобы поведение у существующих установок не поменялось,
 * один раз переводим такие категории на DelayedAutoSkip.
 *
 * Раньше по умолчанию было manualSkipOnFullVideo: true — на видео с меткой «всё видео — реклама»
 * автопропуск (и с задержкой) отключался. Теперь категории работают одинаково на любых видео,
 * поэтому один раз выключаем эту настройку и у существующих установок.
 */

import { CategorySelection, CategorySkipOption } from "../types";
import { supportsDelayedAutoSkip } from "./categories";

const MIGRATION_FLAG = "diemonicDelayedSkipMigrated";
const FULL_VIDEO_MIGRATION_FLAG = "diemonicFullVideoMigrated";

interface MigratableConfig {
    categorySelections: CategorySelection[];
    manualSkipOnFullVideo: boolean;
}

interface MigratableLocal {
    skipProfiles: Record<string, { categorySelections: CategorySelection[] }>;
}

function convertSelections(selections: CategorySelection[] | undefined): boolean {
    let changed = false;
    for (const selection of selections ?? []) {
        if (selection.option === CategorySkipOption.ManualSkip && supportsDelayedAutoSkip(selection.name)) {
            selection.option = CategorySkipOption.DelayedAutoSkip;
            changed = true;
        }
    }

    return changed;
}

export function migrateDiemonicConfig(config: MigratableConfig, local: MigratableLocal): void {
    const flags = config as unknown as Record<string, unknown>;

    if (!flags[FULL_VIDEO_MIGRATION_FLAG]) {
        flags[FULL_VIDEO_MIGRATION_FLAG] = true;
        if (config.manualSkipOnFullVideo) config.manualSkipOnFullVideo = false;
    }

    if (flags[MIGRATION_FLAG]) return;
    flags[MIGRATION_FLAG] = true;

    if (convertSelections(config.categorySelections)) {
        // Переприсваивание нужно, чтобы прокси конфига сохранил изменения
        config.categorySelections = config.categorySelections;
    }

    let profilesChanged = false;
    for (const profile of Object.values(local.skipProfiles ?? {})) {
        profilesChanged = convertSelections(profile.categorySelections) || profilesChanged;
    }
    if (profilesChanged) {
        local.skipProfiles = local.skipProfiles;
    }
}
