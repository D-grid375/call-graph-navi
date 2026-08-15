/**
 * @abstract
 * 実データから採取した ViewModel（フィクスチャ）を読み込むヘルパー。
 *
 * 採取手順は `src/test/fixtures/README.md` を参照。
 */

import * as fs from 'node:fs';
import * as path from 'node:path';

import type { GraphViewModel } from '../../WebviewController/viewmodel/viewModel';

/** フィクスチャの置き場所（out-test/test/helpers から 3 階層上がリポジトリルート） */
const FIXTURE_DIR = path.resolve(
  __dirname,
  '..',
  '..',
  '..',
  'src',
  'test',
  'fixtures'
);

/**
 * 実データから採取した ViewModel を読み込む。
 *
 * @param name 拡張子を除いたファイル名
 * @throws ファイルが存在しない場合。採取手順をメッセージに含める
 */
export function loadFixture(name: string): GraphViewModel {
  const file = path.join(FIXTURE_DIR, `${name}.json`);

  if (!fs.existsSync(file)) {
    throw new Error(
      `フィクスチャが見つかりません: ${file}\n` +
      `採取手順は src/test/fixtures/README.md を参照してください。`
    );
  }

  return JSON.parse(fs.readFileSync(file, 'utf8')) as GraphViewModel;
}

/** 指定したフィクスチャが存在するか */
export function hasFixture(name: string): boolean {
  return fs.existsSync(path.join(FIXTURE_DIR, `${name}.json`));
}
