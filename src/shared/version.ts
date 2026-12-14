/**
 * @abstract
 * バージョン文字列の比較・移行処理の選択を行う純粋関数群。
 * vscode API に依存しないため単体テスト可能。
 */

/**
 * `MAJOR.MINOR.PATCH` 形式のバージョン文字列を数値として比較する。
 * 文字列比較だと `"0.10.0" < "0.9.0"` になってしまうため、`.` で分割して各要素を数値比較する。
 * 要素数が異なる場合、不足分は 0 として扱う（`"1.0"` == `"1.0.0"`）。
 * プレリリース等の数値でない要素は 0 として扱う。
 *
 * @returns `a < b` なら負、`a == b` なら 0、`a > b` なら正
 */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(toNumber);
  const pb = b.split('.').map(toNumber);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

function toNumber(part: string): number {
  const n = parseInt(part, 10);
  return Number.isNaN(n) ? 0 : n;
}

/**
 * 前回起動バージョンから現在バージョンへの更新で実行すべき移行処理を選ぶ。
 *
 * - `prev` が未記録（新規インストール、または記録導入前のバージョンからの更新）: 何も選ばない
 * - 更新時: `prev < version <= current` を満たすものをバージョン昇順で返す
 * - 同一バージョン・ダウングレード時: 何も選ばない
 *
 * @param migrations 移行処理の一覧（順不同）
 * @param prev 前回起動時のバージョン（未記録なら undefined）
 * @param current 現在のバージョン
 */
export function selectMigrations<T extends { version: string }>(
  migrations: readonly T[],
  prev: string | undefined,
  current: string,
): T[] {
  if (prev === undefined) {
    return [];
  }
  return migrations
    .filter(
      (m) => compareVersions(prev, m.version) < 0 && compareVersions(m.version, current) <= 0,
    )
    .sort((x, y) => compareVersions(x.version, y.version));
}
