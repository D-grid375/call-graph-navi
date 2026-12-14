/**
 * @abstract
 * 起動バージョンの記録と、バージョン更新時の移行処理
 *
 * @description
 * 責務
 * - 前回起動時の拡張機能バージョンを globalState に記録する
 * - 前回起動バージョンから更新された場合、その間に追加された移行処理を実行する
 *
 * 移行処理の追加方法
 * - {@link MIGRATIONS} に `{ version, run }` を追加する
 * - `version` 未満のバージョンから `version` 以上へ更新したユーザーに対して一度だけ実行される
 * - 新規インストール（記録なし）では実行されない
 */

import * as vscode from 'vscode';
import { compareVersions, selectMigrations } from './shared/version';

/** 前回起動時のバージョンを保存する globalState のキー */
const LAST_RUN_VERSION_KEY = 'lastRunVersion';

/** バージョン更新時の移行処理 */
interface Migration {
  /** この移行処理を導入したバージョン */
  version: string;
  /**
   * 移行処理本体。
   * @param prev 前回起動時のバージョン
   * @param context 拡張機能コンテキスト
   */
  run(prev: string, context: vscode.ExtensionContext): Promise<void>;
}

/** 移行処理の一覧 */
const MIGRATIONS: Migration[] = [];

/**
 * 前回起動バージョンを読み出し、必要な移行処理を実行した上で現在のバージョンを記録する。
 *
 * - 移行処理がすべて成功した場合のみ記録を更新する（失敗時は次回起動で再実行される）
 * - ダウングレード時は移行処理を実行せず、記録のみ更新する
 * - 例外は握りつぶしてログ出力のみ行い、拡張機能の起動を妨げない
 *
 * @param context 拡張機能コンテキスト
 */
export async function runVersionMigrations(context: vscode.ExtensionContext): Promise<void> {
  try {
    // Settings Sync 有効時はマシン間で記録を共有する
    context.globalState.setKeysForSync([LAST_RUN_VERSION_KEY]);

    const current: string = context.extension.packageJSON.version;
    const prev = context.globalState.get<string>(LAST_RUN_VERSION_KEY);

    // バージョン記録有＆更新無し：何もしない
    if (prev !== undefined && compareVersions(prev, current) === 0) {
      return;
    }

    // バージョン更新に対してタスク実行
    for (const migration of selectMigrations(MIGRATIONS, prev, current)) {
      // selectMigrations は prev 未記録時に空配列を返すため、ここでは prev は必ず存在する
      await migration.run(prev as string, context);
    }

    // バージョン記録更新
    await context.globalState.update(LAST_RUN_VERSION_KEY, current);
  } catch (err) {
    console.error('[CallGraphNavi] Version migration failed:', err);
  }
}
