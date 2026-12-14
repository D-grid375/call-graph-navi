/**
 * @abstract
 * バージョン比較・移行処理選択（`shared/version`）の単体テスト。
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { compareVersions, selectMigrations } from '../shared/version';

describe('version', () => {
  describe('compareVersions', () => {
    it('同一バージョンは 0', () => {
      assert.equal(compareVersions('0.5.0', '0.5.0'), 0);
    });

    it('各要素を数値として比較する（文字列比較にならない）', () => {
      assert.ok(compareVersions('0.9.0', '0.10.0') < 0);
      assert.ok(compareVersions('0.10.0', '0.9.0') > 0);
    });

    it('上位の要素が優先される', () => {
      assert.ok(compareVersions('1.0.0', '0.99.99') > 0);
      assert.ok(compareVersions('0.5.1', '0.6.0') < 0);
    });

    it('要素数が異なる場合は不足分を 0 とみなす', () => {
      assert.equal(compareVersions('1.0', '1.0.0'), 0);
      assert.ok(compareVersions('1.0', '1.0.1') < 0);
    });
  });

  describe('selectMigrations', () => {
    const migrations = [{ version: '0.7.0' }, { version: '0.5.1' }, { version: '0.6.0' }];
    const versionsOf = (ms: Array<{ version: string }>) => ms.map((m) => m.version);

    it('前回バージョン未記録（新規インストール）では何も選ばない', () => {
      assert.deepEqual(selectMigrations(migrations, undefined, '0.7.0'), []);
    });

    it('prev < version <= current のものをバージョン昇順で選ぶ', () => {
      assert.deepEqual(versionsOf(selectMigrations(migrations, '0.5.0', '0.7.0')), [
        '0.5.1',
        '0.6.0',
        '0.7.0',
      ]);
    });

    it('前回バージョンと同じものは選ばない', () => {
      assert.deepEqual(versionsOf(selectMigrations(migrations, '0.6.0', '0.7.0')), ['0.7.0']);
    });

    it('現在バージョンより新しいものは選ばない', () => {
      assert.deepEqual(versionsOf(selectMigrations(migrations, '0.5.0', '0.6.0')), [
        '0.5.1',
        '0.6.0',
      ]);
    });

    it('同一バージョン・ダウングレードでは何も選ばない', () => {
      assert.deepEqual(selectMigrations(migrations, '0.7.0', '0.7.0'), []);
      assert.deepEqual(selectMigrations(migrations, '0.7.0', '0.6.0'), []);
    });
  });
});
