/**
 * D!EMONIC: автоматический пропуск с задержкой.
 *
 * Для категорий с опцией {@link CategorySkipOption.DelayedAutoSkip} оригинальный SponsorBlock
 * ведёт себя как при ручном пропуске (показывает уведомление с кнопкой «Пропустить»),
 * а этот модуль ведёт обратный отсчёт. Отсчёт отображается прямо в уведомлении
 * (SkipNoticeComponent подписывается через {@link subscribeDelayedSkip}): цифра в квадратике
 * справа и белая обводка, которая заполняется по часовой стрелке от верхней середины.
 * Когда отсчёт доходит до нуля, вызывается колбэк, который выполняет обычный пропуск.
 *
 * Отсчёт отменяется, если:
 *  - пользователь закрыл уведомление крестиком;
 *  - пользователь нажал «Пропустить» (пропуск выполняется сразу);
 *  - видео ушло за пределы сегмента (пользователь перемотал);
 *  - видео-элемент пропал со страницы или сменилось видео ({@link cancelDelayedSkip} из resetValues).
 * Пока видео на паузе, отсчёт не идёт.
 */

import { ActionType, CategorySkipOption, SponsorTime } from "../types";
import { getCategorySelection } from "../utils/skipRule";

/** Сколько «тиков» показывает отсчёт (5, 4, 3, 2, 1). */
const COUNTDOWN_STEPS = 5;
/** Длительность одного тика, мс. Полная задержка = COUNTDOWN_STEPS * STEP_DURATION_MS. */
const STEP_DURATION_MS = 1000;
/** Как часто проверяем состояние видео и обновляем обводку, мс. */
const TICK_INTERVAL_MS = 30;
/** Допуск при проверке, что видео всё ещё внутри сегмента, сек. */
const RANGE_TOLERANCE_SECONDS = 1;
/** Перематываем на столько секунд раньше конца сегмента, чтобы не пропустить начало контента. */
export const PRE_SKIP_SECONDS = 2;

export interface DelayedSkipState {
    segmentUUID: string;
    /** Цифра для квадратика: 5, 4, 3, 2, 1. */
    secondsLeft: number;
    /** 0..1 — насколько заполнена обводка. */
    progress: number;
}

type Listener = (state: DelayedSkipState | null) => void;

let activeCountdown: { segmentUUID: string; segment: SponsorTime; cancel: () => void } | null = null;
let currentState: DelayedSkipState | null = null;
const listeners = new Set<Listener>();

export function log(message: string): void {
    console.log("%c🚫[D!EMONIC SponsorBlock] " + message, "background: #464646b9; color: rgb(255, 46, 143)");
}

function setState(state: DelayedSkipState | null): void {
    currentState = state;
    for (const listener of [...listeners]) {
        try {
            listener(state);
        } catch (e) {
            console.error(e);
        }
    }
}

/** Подписка на состояние отсчёта. Слушатель сразу получает текущее состояние. Возвращает функцию отписки. */
export function subscribeDelayedSkip(listener: Listener): () => void {
    listeners.add(listener);
    listener(currentState);
    return () => listeners.delete(listener);
}

/** Нужно ли для сегмента запускать отсчёт. Действует только на обычные (не mute/poi/chapter) сегменты. */
export function isDelayedAutoSkipSegment(segment: SponsorTime | undefined): boolean {
    return !!segment
        && segment.actionType === ActionType.Skip
        && getCategorySelection(segment)?.option === CategorySkipOption.DelayedAutoSkip;
}

/**
 * Возвращает новый skipTime, у которого конец сдвинут на PRE_SKIP_SECONDS раньше.
 * Исходный массив не изменяется (часто это ссылка на segment.segment).
 */
export function withPreSkipOffset(skipTime: number[], segments: SponsorTime[]): number[] {
    const [start, end] = skipTime;
    if (segments[0]?.actionType !== ActionType.Skip
            || !Number.isFinite(start) || !Number.isFinite(end)
            || end - PRE_SKIP_SECONDS <= start) {
        return skipTime;
    }

    return [start, end - PRE_SKIP_SECONDS];
}

/**
 * true, если видео уже в «хвосте» сегмента — там, куда мы перематываем (PRE_SKIP_SECONDS до конца),
 * либо вызов пришёл от служебного события «конец сегмента» (skipTime[0] === конец сегмента).
 * В этом случае сегмент уже пропущен: отсчёт и уведомление заново показывать не нужно.
 */
export function isInSkippedTail(segment: SponsorTime, skipTime: number[], currentTime: number): boolean {
    const [start, end] = segment.segment;
    if (skipTime[0] >= end) return true;

    const landing = withPreSkipOffset([start, end], [segment])[1];
    return landing < end && currentTime >= landing - 0.25;
}

export function cancelDelayedSkip(reason?: string): void {
    if (!activeCountdown) return;

    if (reason) log("Отсчёт отменён: " + reason);
    const countdown = activeCountdown;
    activeCountdown = null;
    countdown.cancel();
    setState(null);
}

/** Отменяет отсчёт, только если он идёт для одного из этих сегментов. */
export function cancelDelayedSkipForSegments(segments: SponsorTime[], reason?: string): void {
    if (activeCountdown && segments.some((s) => s?.UUID === activeCountdown.segmentUUID)) {
        cancelDelayedSkip(reason);
    }
}

/**
 * Отменяет отсчёт, если после смены правил (стал известен канал, изменился профиль) пропускать сегмент больше не нужно.
 * @returns сегмент, отсчёт которого отменён
 */
export function cancelOutdatedDelayedSkip(stillNeeded: (segment: SponsorTime) => boolean): SponsorTime | null {
    if (!activeCountdown || stillNeeded(activeCountdown.segment)) return null;

    const segment = activeCountdown.segment;
    cancelDelayedSkip("изменились правила пропуска");
    return segment;
}

/**
 * Запускает отсчёт для сегмента. Предыдущий отсчёт (если был) отменяется.
 * @param onSkip вызывается, когда отсчёт закончился и видео всё ещё внутри сегмента
 */
export function startDelayedSkip(video: HTMLVideoElement, segment: SponsorTime, onSkip: () => void): void {
    cancelDelayedSkip();

    const [start, end] = segment.segment;
    if (!video || !(end > start)) return;

    const totalMs = COUNTDOWN_STEPS * STEP_DURATION_MS;
    let elapsedMs = 0;
    let lastTick = performance.now();

    const tick = () => {
        const now = performance.now();
        const delta = now - lastTick;
        lastTick = now;

        if (!video.isConnected) {
            cancelDelayedSkip("видео пропало со страницы");
            return;
        }

        const time = video.currentTime;
        if (time < start - RANGE_TOLERANCE_SECONDS || time > end + RANGE_TOLERANCE_SECONDS) {
            cancelDelayedSkip(`видео вне сегмента (${time.toFixed(1)} не в [${start.toFixed(1)}, ${end.toFixed(1)}])`);
            return;
        }

        if (!video.paused && !video.seeking) {
            elapsedMs += delta;
        }

        if (elapsedMs >= totalMs) {
            cancelDelayedSkip();
            log(`Пропускаем сегмент ${segment.category} [${start.toFixed(1)} - ${end.toFixed(1)}]`);
            onSkip();
            return;
        }

        setState({
            segmentUUID: segment.UUID,
            secondsLeft: Math.ceil((totalMs - elapsedMs) / STEP_DURATION_MS),
            progress: elapsedMs / totalMs
        });
    };

    const timer = window.setInterval(tick, TICK_INTERVAL_MS);
    activeCountdown = {
        segmentUUID: segment.UUID,
        segment,
        cancel: () => window.clearInterval(timer)
    };

    log(`Запущен отсчёт для сегмента ${segment.category} [${start.toFixed(1)} - ${end.toFixed(1)}]`);
    tick();
}

/**
 * Угол conic-gradient (в градусах, 0 = верх, по часовой), до которого надо закрасить обводку
 * прямоугольника w×h, чтобы закрашенная доля периметра (от верхней середины по часовой) была равна progress.
 * Так обводка заполняется с равномерной скоростью, а не с равномерной угловой.
 */
export function progressToAngle(progress: number, w: number, h: number): number {
    if (progress <= 0) return 0;
    if (progress >= 1 || !(w > 0) || !(h > 0)) return 360;

    let d = progress * 2 * (w + h);
    let x: number, y: number; // относительно центра, y вниз
    if (d <= w / 2) {
        x = d; y = -h / 2;
    } else if ((d -= w / 2) <= h) {
        x = w / 2; y = -h / 2 + d;
    } else if ((d -= h) <= w) {
        x = w / 2 - d; y = h / 2;
    } else if ((d -= w) <= h) {
        x = -w / 2; y = h / 2 - d;
    } else {
        d -= h;
        x = -w / 2 + d; y = -h / 2;
    }

    const angle = Math.atan2(x, -y) * 180 / Math.PI;
    return angle < 0 ? angle + 360 : angle;
}
