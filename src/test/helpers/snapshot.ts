/**
 * @abstract
 * スナップショットテスト用のヘルパー。
 *
 * 期待値ファイルが無ければ作成し、あれば比較する。
 * 意図的に描画を変更した場合は環境変数 `UPDATE_SNAPSHOTS=1` を付けて
 * 実行すると期待値を更新できる（`npm run test:update`）。
 */

import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';

/** 期待値の保存先（out-test 配下ではなくソースツリー側に置く） */
const SNAPSHOT_DIR = path.resolve(
  __dirname,
  '..',
  '..',
  '..',
  'src',
  'test',
  '__snapshots__'
);

function isUpdateMode(): boolean {
  return process.env.UPDATE_SNAPSHOTS === '1';
}

/**
 * 実際の値を期待値ファイルと比較する。
 *
 * @param name スナップショット名（ファイル名になる。拡張子不要）
 * @param actual 比較したい文字列
 */
export function assertMatchesSnapshot(name: string, actual: string): void {
  const file = path.join(SNAPSHOT_DIR, `${name}.snap.svg`);
  const normalized = normalize(actual);

  if (!fs.existsSync(file)) {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
    fs.writeFileSync(file, normalized, 'utf8');
    // 新規作成時は比較対象が無いので通す。生成物は必ず目視で確認すること。
    console.log(`  [snapshot] 新規作成: ${path.relative(process.cwd(), file)}`);
    return;
  }

  if (isUpdateMode()) {
    fs.writeFileSync(file, normalized, 'utf8');
    console.log(`  [snapshot] 更新: ${path.relative(process.cwd(), file)}`);
    return;
  }

  const expected = fs.readFileSync(file, 'utf8');
  assert.equal(
    normalized,
    expected,
    `スナップショット "${name}" が期待値と異なります。\n` +
    `意図した変更であれば UPDATE_SNAPSHOTS=1 を付けて実行し、期待値を更新してください。`
  );
}

/**
 * 比較しやすいよう SVG を整形する。
 * タグごとに改行を入れて差分の行数を抑える。
 */
function normalize(svg: string): string {
  return svg.replace(/></g, '>\n<').trim() + '\n';
}
