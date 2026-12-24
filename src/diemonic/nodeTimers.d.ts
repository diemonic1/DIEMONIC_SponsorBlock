/**
 * D!EMONIC: апстрим подтянул @types/node 26, где NodeJS.Timer больше не совместим с NodeJS.Timeout,
 * а код (в том числе сабмодуль maze-utils) передаёт Timer в clearTimeout/clearInterval.
 * Только типы, на сборку не влияет. Удалить, когда апстрим исправит это у себя.
 */
declare namespace NodeJS {
    interface Timer {
        close(): this;
        _onTimeout(...args: unknown[]): void;
    }
}
