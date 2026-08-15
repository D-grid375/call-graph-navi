/**
 * @abstract
 * ViewModel コンポーネント（`viewModel` + `viewModelHistory`）の単体テスト。
 *
 * 対象モジュールは `vscode` API にも DOM にも依存しないため、
 * VS Code を起動せず Node.js 上で直接テストできる。
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import {
  collectReachableNodes,
  collectVisibleReachableNodes,
  createGraphViewModel,
  getViewModel,
  hideFile,
  hideNodes,
  hideUnreachableNodes,
  setViewModel,
  unhideFile,
  unhideNode,
  updateSearchHitNodes,
  updateSearchSelectNode,
  type GraphViewModel,
} from '../WebviewController/viewmodel/viewModel';
import type { CallGraphData } from '../shared/types';
import {
  canRedo,
  canUndo,
  clearHistory,
  getHistoryState,
  pushHistory,
  redoVM,
  setHistoryChangeCallback,
  setHistoryPersistStateCallback,
  setHistoryState,
  undoVM,
} from '../WebviewController/viewmodel/viewModelHistory';
import { hasFixture, loadFixture } from './helpers/fixture';

/** 実データから採取した ViewModel のフィクスチャ名 */
const REAL_FIXTURE = 'real-graph';

/**
 * 呼び出し関係を持つ ViewModel を `createGraphViewModel` 経由で作る。
 *
 * incoming グラフを想定し、エッジは常に `caller -> callee` の向きで表す。
 * 既定の構成は次の 2 ファイル・3 ノード。
 *
 *   b.c:  deep ─┐
 *   a.c:        helper ─┐
 *   a.c:                main(root)
 *
 * @param edges エッジ定義。省略時は `deep -> helper -> main`
 * @param nodeFiles ノードとファイルの対応。省略時は上図のとおり
 */
function makeCallGraph(
  edges: Array<[string, string]> = [['helper', 'main'], ['deep', 'helper']],
  nodeFiles: Record<string, string> = {
    main: '/p/a.c',
    helper: '/p/a.c',
    deep: '/p/b.c',
  }
): GraphViewModel {
  const nodeIds = Object.keys(nodeFiles);
  const filePaths = [...new Set(Object.values(nodeFiles))];

  const data: CallGraphData = {
    rootNodeId: 'main',
    direction: 'incoming',
    nodes: nodeIds.map((id) => ({
      id,
      name: id,
      filePath: nodeFiles[id],
      line: 0,
      character: 0,
      kind: 'function',
      isRoot: id === 'main',
    })),
    edges: edges.map(([from, to]) => ({ from, to })),
    files: filePaths.map((filePath) => ({
      filePath,
      displayName: filePath.split('/').pop() ?? filePath,
      nodeIds: nodeIds.filter((id) => nodeFiles[id] === filePath),
    })),
  };

  return createGraphViewModel(data);
}

/** 表示中のノード ID をソート済み配列で返す */
function visibleNodeIds(vm: GraphViewModel): string[] {
  return vm.nodes
    .filter((n) => n.view.visibility === 'visible')
    .map((n) => n.id)
    .sort();
}

/** 表示中のエッジを `from->to` の文字列配列（ソート済み）で返す */
function visibleEdgeIds(vm: GraphViewModel): string[] {
  return vm.edges
    .filter((e) => e.view.visibility === 'visible')
    .map((e) => e.id)
    .sort();
}

/** 現在の ViewModel の指定ノードの visibility を取得する */
function visibilityOf(nodeId: string): string | undefined {
  return getViewModel()?.nodes.find((n) => n.id === nodeId)?.view.visibility;
}

/**
 * 現在の ViewModel の指定ノードを hidden にする。
 * 履歴テストで「ViewModel が破壊的に変更された」状況を作るために使う。
 */
function hideNode(nodeId: string): void {
  const vm = getViewModel();
  if (vm) {
    hideNodes(vm, new Set([nodeId]));
  }
}

describe('viewModel', () => {
  describe('createGraphViewModel', () => {
    it('全ノード・全エッジを visible の初期状態で生成する', () => {
      const vm = makeCallGraph();

      assert.deepEqual(visibleNodeIds(vm), ['deep', 'helper', 'main']);
      assert.deepEqual(visibleEdgeIds(vm), ['deep->helper', 'helper->main']);
      assert.ok(vm.nodes.every((n) => !n.view.searchHit && !n.view.searchSelect));
    });

    it('元データを破壊せず files は複製される', () => {
      const vm = makeCallGraph();
      vm.files[0].nodeIds.push('injected');

      // 生成し直しても前回の変更が残らない
      const fresh = makeCallGraph();
      assert.ok(!fresh.files[0].nodeIds.includes('injected'));
    });
  });

  describe('hideNodes', () => {
    it('指定ノードと、それを端点とするエッジを hidden にする', () => {
      const vm = makeCallGraph();

      hideNodes(vm, new Set(['helper']));

      assert.deepEqual(visibleNodeIds(vm), ['deep', 'main']);
      // helper を端点に持つエッジは両方消える
      assert.deepEqual(visibleEdgeIds(vm), []);
    });
  });

  describe('hideUnreachableNodes', () => {
    it('ルートから到達できなくなったノードを hidden にする', () => {
      const vm = makeCallGraph();

      // helper を消すと deep はルートへ到達できなくなる
      hideNodes(vm, new Set(['helper']));
      hideUnreachableNodes(vm);

      assert.deepEqual(visibleNodeIds(vm), ['main']);
    });

    it('到達可能なノードは維持する', () => {
      // main を 2 経路から呼ぶ形にする
      const vm = makeCallGraph(
        [['helper', 'main'], ['deep', 'main']],
        { main: '/p/a.c', helper: '/p/a.c', deep: '/p/b.c' }
      );

      hideNodes(vm, new Set(['helper']));
      hideUnreachableNodes(vm);

      // deep は main へ直接繋がっているので残る
      assert.deepEqual(visibleNodeIds(vm), ['deep', 'main']);
    });

    it('ルートが非表示なら何もしない', () => {
      const vm = makeCallGraph();
      hideNodes(vm, new Set(['main']));

      hideUnreachableNodes(vm);

      // ルート非表示時は早期 return するため helper / deep は残ったまま
      assert.deepEqual(visibleNodeIds(vm), ['deep', 'helper']);
    });
  });

  describe('unhideNode', () => {
    it('再表示したノードとルートまでの経路を復元する', () => {
      const vm = makeCallGraph();
      hideNodes(vm, new Set(['helper']));
      hideUnreachableNodes(vm);
      assert.deepEqual(visibleNodeIds(vm), ['main']);

      // deep を再表示すると、経路上の helper も復活する
      unhideNode(vm, 'deep');

      assert.deepEqual(visibleNodeIds(vm), ['deep', 'helper', 'main']);
      assert.deepEqual(visibleEdgeIds(vm), ['deep->helper', 'helper->main']);
    });

    it('表示中ノードから入ってくるエッジも再表示する', () => {
      // helper と deep が両方 main を呼ぶ。さらに deep -> helper もある
      const vm = makeCallGraph(
        [['helper', 'main'], ['deep', 'main'], ['deep', 'helper']],
        { main: '/p/a.c', helper: '/p/a.c', deep: '/p/b.c' }
      );

      hideNodes(vm, new Set(['deep']));
      hideUnreachableNodes(vm);
      assert.deepEqual(visibleNodeIds(vm), ['helper', 'main']);

      unhideNode(vm, 'deep');

      // deep -> helper（表示中ノードへ入るエッジ）も復活する
      assert.deepEqual(visibleEdgeIds(vm), [
        'deep->helper',
        'deep->main',
        'helper->main',
      ]);
    });

    it('循環参照があっても無限再帰しない', () => {
      const vm = makeCallGraph(
        [['helper', 'main'], ['deep', 'helper'], ['helper', 'deep']],
        { main: '/p/a.c', helper: '/p/a.c', deep: '/p/b.c' }
      );

      hideNodes(vm, new Set(['helper', 'deep']));
      unhideNode(vm, 'deep');

      assert.deepEqual(visibleNodeIds(vm), ['deep', 'helper', 'main']);
    });
  });

  describe('hideFile / unhideFile', () => {
    it('ファイル内の全ノードを hidden にする', () => {
      const vm = makeCallGraph();

      hideFile(vm, '/p/b.c');

      assert.deepEqual(visibleNodeIds(vm), ['helper', 'main']);
    });

    it('ルートを含むファイルは非表示にできない', () => {
      const vm = makeCallGraph();

      hideFile(vm, '/p/a.c'); // main が属するファイル

      assert.deepEqual(visibleNodeIds(vm), ['deep', 'helper', 'main']);
    });

    it('ファイル内の全ノードを再表示する', () => {
      const vm = makeCallGraph();
      hideFile(vm, '/p/b.c');
      assert.deepEqual(visibleNodeIds(vm), ['helper', 'main']);

      unhideFile(vm, '/p/b.c');

      assert.deepEqual(visibleNodeIds(vm), ['deep', 'helper', 'main']);
    });
  });

  describe('collectReachableNodes', () => {
    it('forward はエッジの向きに沿って辿る', () => {
      const vm = makeCallGraph();

      const reached = collectReachableNodes('deep', vm.edges, 'forward');

      assert.deepEqual([...reached].sort(), ['deep', 'helper', 'main']);
    });

    it('reverse はエッジの逆向きに辿る', () => {
      const vm = makeCallGraph();

      const reached = collectReachableNodes('main', vm.edges, 'reverse');

      assert.deepEqual([...reached].sort(), ['deep', 'helper', 'main']);
    });
  });

  describe('collectVisibleReachableNodes', () => {
    it('incoming グラフでは既定でルートから逆方向に辿る', () => {
      const vm = makeCallGraph();

      const reached = collectVisibleReachableNodes('main', vm, 'default');

      assert.deepEqual([...reached].sort(), ['deep', 'helper', 'main']);
    });

    it('非表示のノード・エッジは辿らない', () => {
      const vm = makeCallGraph();
      hideNodes(vm, new Set(['helper']));

      const reached = collectVisibleReachableNodes('main', vm, 'default');

      assert.deepEqual([...reached].sort(), ['main']);
    });
  });

  describe('updateSearchHitNodes', () => {
    it('ヒットした可視ノードだけ searchHit を立てる', () => {
      const vm = makeCallGraph();

      const changed = updateSearchHitNodes(vm, ['helper', 'deep']);

      assert.equal(changed, true);
      assert.deepEqual(
        vm.nodes.filter((n) => n.view.searchHit).map((n) => n.id).sort(),
        ['deep', 'helper']
      );
    });

    it('非表示ノードはヒットしても searchHit を立てない', () => {
      const vm = makeCallGraph();
      hideNodes(vm, new Set(['deep']));

      updateSearchHitNodes(vm, ['deep']);

      assert.deepEqual(vm.nodes.filter((n) => n.view.searchHit), []);
    });

    it('変化が無ければ false を返す', () => {
      const vm = makeCallGraph();
      updateSearchHitNodes(vm, ['helper']);

      assert.equal(updateSearchHitNodes(vm, ['helper']), false);
    });

    it('空配列で全解除される', () => {
      const vm = makeCallGraph();
      updateSearchHitNodes(vm, ['helper']);

      updateSearchHitNodes(vm, []);

      assert.deepEqual(vm.nodes.filter((n) => n.view.searchHit), []);
    });
  });

  describe('updateSearchSelectNode', () => {
    it('指定ノードだけ searchSelect を立て、他は解除する', () => {
      const vm = makeCallGraph();
      updateSearchSelectNode(vm, 'helper');

      updateSearchSelectNode(vm, 'deep');

      assert.deepEqual(
        vm.nodes.filter((n) => n.view.searchSelect).map((n) => n.id),
        ['deep']
      );
    });

    it('undefined を渡すと全解除される', () => {
      const vm = makeCallGraph();
      updateSearchSelectNode(vm, 'helper');

      updateSearchSelectNode(vm, undefined);

      assert.deepEqual(vm.nodes.filter((n) => n.view.searchSelect), []);
    });

    it('非表示ノードは選択できない', () => {
      const vm = makeCallGraph();
      hideNodes(vm, new Set(['deep']));

      updateSearchSelectNode(vm, 'deep');

      assert.deepEqual(vm.nodes.filter((n) => n.view.searchSelect), []);
    });
  });

  describe('hideNodes と searchSelect の連動', () => {
    it('非表示になったノードの searchSelect は解除される', () => {
      const vm = makeCallGraph();
      updateSearchSelectNode(vm, 'deep');

      hideNodes(vm, new Set(['deep']));

      assert.deepEqual(vm.nodes.filter((n) => n.view.searchSelect), []);
    });
  });
});

describe('viewModelHistory', () => {
  beforeEach(() => {
    // モジュールスコープの状態がテスト間で漏れるため、毎回リセットする
    clearHistory();
    setViewModel(null);
    // コールバックは既定で何もしないものに戻す
    setHistoryChangeCallback(() => { });
    setHistoryPersistStateCallback(() => { });
  });

  describe('pushHistory', () => {
    it('ViewModel が未設定なら何も記録しない', () => {
      pushHistory();
      assert.equal(getHistoryState().history.length, 0);
      assert.equal(getHistoryState().index, -1);
    });

    it('記録すると index が末尾を指す', () => {
      setViewModel(makeCallGraph());
      pushHistory();

      const state = getHistoryState();
      assert.equal(state.history.length, 1);
      assert.equal(state.index, 0);
    });

    it('記録内容は元の ViewModel と独立している（ノード・エッジ・ファイル）', () => {
      setViewModel(makeCallGraph());
      pushHistory();

      // 記録後に現在の ViewModel を破壊的に変更する。
      // hideNodes はノードだけでなく端点のエッジも hidden にする
      hideNode('helper');
      getViewModel()?.files[0].nodeIds.push('injected');

      const recorded = getHistoryState().history[0];

      // ノード：履歴側は visible のまま
      assert.equal(
        recorded.nodes.find((n) => n.id === 'helper')?.view.visibility,
        'visible'
      );
      assert.equal(visibilityOf('helper'), 'hidden');

      // エッジ：履歴側は全て visible のまま
      assert.deepEqual(visibleEdgeIds(recorded), [
        'deep->helper',
        'helper->main',
      ]);
      assert.deepEqual(visibleEdgeIds(getViewModel()!), []);

      // ファイル：履歴側に追記が漏れていない
      assert.ok(!recorded.files[0].nodeIds.includes('injected'));
    });

    it('Undo 後に記録すると Redo 分が切り捨てられる', () => {
      setViewModel(makeCallGraph());
      pushHistory();          // 0: a=visible
      hideNode('helper');
      pushHistory();          // 1: a=hidden

      undoVM();               // index=0 に戻る
      assert.equal(canRedo(), true);

      hideNode('main');       // 別の変更
      pushHistory();          // 分岐が確定

      assert.equal(canRedo(), false);
      assert.equal(getHistoryState().history.length, 2);
    });
  });

  describe('undoVM / redoVM', () => {
    it('履歴が 1 件のみなら Undo できない', () => {
      setViewModel(makeCallGraph());
      pushHistory();

      assert.equal(canUndo(), false);
      assert.equal(undoVM(), false);
    });

    it('Undo でグラフ構造全体（ノード・エッジ）が戻る', () => {
      setViewModel(makeCallGraph());
      pushHistory();          // helper=visible
      hideNode('helper');
      pushHistory();          // helper=hidden、端点のエッジも hidden

      assert.equal(visibilityOf('helper'), 'hidden');
      assert.deepEqual(visibleEdgeIds(getViewModel()!), []);

      assert.equal(undoVM(), true);

      assert.equal(visibilityOf('helper'), 'visible');
      assert.deepEqual(visibleNodeIds(getViewModel()!), [
        'deep',
        'helper',
        'main',
      ]);
      assert.deepEqual(visibleEdgeIds(getViewModel()!), [
        'deep->helper',
        'helper->main',
      ]);
    });

    it('Redo で 1 つ先の状態に進む', () => {
      setViewModel(makeCallGraph());
      pushHistory();
      hideNode('helper');
      pushHistory();

      undoVM();
      assert.equal(visibilityOf('helper'), 'visible');

      assert.equal(redoVM(), true);
      assert.equal(visibilityOf('helper'), 'hidden');
    });

    it('最新位置では Redo できない', () => {
      setViewModel(makeCallGraph());
      pushHistory();
      hideNode('helper');
      pushHistory();

      assert.equal(canRedo(), false);
      assert.equal(redoVM(), false);
    });

    it('復元した ViewModel は履歴側と独立している', () => {
      setViewModel(makeCallGraph());
      pushHistory();
      hideNode('helper');
      pushHistory();

      undoVM();
      // 復元後の ViewModel を破壊的に変更しても履歴は汚れない
      hideNode('helper');

      const oldest = getHistoryState().history[0];
      assert.equal(
        oldest.nodes.find((n) => n.id === 'helper')?.view.visibility,
        'visible'
      );
      assert.deepEqual(visibleEdgeIds(oldest), ['deep->helper', 'helper->main']);
    });

    it('Undo と Redo を往復しても整合が保たれる', () => {
      setViewModel(makeCallGraph());
      pushHistory();          // 0
      hideNode('helper');
      pushHistory();          // 1
      hideNode('main');
      pushHistory();          // 2

      assert.equal(undoVM(), true);   // 1
      assert.equal(undoVM(), true);   // 0
      assert.equal(undoVM(), false);  // これ以上戻れない
      assert.equal(visibilityOf('helper'), 'visible');

      assert.equal(redoVM(), true);   // 1
      assert.equal(redoVM(), true);   // 2
      assert.equal(redoVM(), false);  // これ以上進めない
      assert.equal(visibilityOf('main'), 'hidden');
    });
  });

  describe('clearHistory', () => {
    it('履歴を空にして index を -1 に戻す', () => {
      setViewModel(makeCallGraph());
      pushHistory();
      pushHistory();

      clearHistory();

      const state = getHistoryState();
      assert.equal(state.history.length, 0);
      assert.equal(state.index, -1);
      assert.equal(canUndo(), false);
      assert.equal(canRedo(), false);
    });
  });

  describe('getHistoryState / setHistoryState', () => {
    it('保存した状態を復元でき、Undo / Redo が継続できる', () => {
      setViewModel(makeCallGraph());
      pushHistory();
      hideNode('helper');
      pushHistory();
      undoVM();

      const saved = getHistoryState();

      // Webview 再生成を模擬してモジュール状態を捨てる
      clearHistory();
      setViewModel(null);
      assert.equal(getHistoryState().history.length, 0);

      setHistoryState(saved);

      assert.equal(getHistoryState().index, saved.index);
      assert.equal(getHistoryState().history.length, 2);
      assert.equal(canRedo(), true);
    });

    it('undefined を渡しても空状態として扱う（旧スナップショット互換）', () => {
      setViewModel(makeCallGraph());
      pushHistory();

      setHistoryState(undefined);

      const state = getHistoryState();
      assert.equal(state.history.length, 0);
      assert.equal(state.index, -1);
    });
  });

  describe('コールバック', () => {
    it('記録・Undo・Redo・クリアで変更通知が呼ばれる', () => {
      let changeCount = 0;
      setHistoryChangeCallback(() => { changeCount += 1; });

      setViewModel(makeCallGraph());
      pushHistory();
      hideNode('helper');
      pushHistory();
      const afterPush = changeCount;
      assert.ok(afterPush >= 2, `記録で通知される (実際: ${afterPush})`);

      undoVM();
      assert.ok(changeCount > afterPush, 'Undo で通知される');

      const beforeClear = changeCount;
      clearHistory();
      assert.ok(changeCount > beforeClear, 'クリアで通知される');
    });

    it('記録・Undo・クリアで永続化要求が呼ばれる', () => {
      let persistCount = 0;
      setHistoryPersistStateCallback(() => { persistCount += 1; });

      setViewModel(makeCallGraph());
      pushHistory();
      assert.ok(persistCount >= 1, '記録で永続化される');

      hideNode('helper');
      pushHistory();
      const before = persistCount;
      undoVM();
      assert.ok(persistCount > before, 'Undo で永続化される');
    });
  });

  /**
   * 実際にツールを動かして採取した ViewModel での検証。
   *
   * 手組みでは再現しにくい規模・構造（多数のファイル、同一ファイル内の呼び出し、
   * 1 ノードへの多重流入、Windows のパス区切りを含む長いノード ID）を対象にする。
   * フィクスチャが未採取ならスキップする。
   */
  describe('実データでの履歴操作', { skip: !hasFixture(REAL_FIXTURE) }, () => {
    /** フィクスチャ内の非ルートノードを 1 つ選ぶ */
    function pickNonRootId(vm: GraphViewModel): string {
      const node = vm.nodes.find((n) => n.id !== vm.rootNodeId);
      assert.ok(node, '非ルートノードが存在すること');
      return node.id;
    }

    it('グラフ全体がディープコピーされる', () => {
      setViewModel(loadFixture(REAL_FIXTURE));
      const original = getViewModel()!;
      const nodeCount = original.nodes.length;
      const edgeCount = original.edges.length;
      const fileCount = original.files.length;

      pushHistory();

      // 現在の ViewModel を破壊的に変更する
      const targetId = pickNonRootId(original);
      hideNode(targetId);
      original.files[0].nodeIds.push('injected');

      const recorded = getHistoryState().history[0];

      // 件数が保たれている
      assert.equal(recorded.nodes.length, nodeCount);
      assert.equal(recorded.edges.length, edgeCount);
      assert.equal(recorded.files.length, fileCount);

      // 履歴側は変更前の状態のまま
      assert.equal(
        recorded.nodes.find((n) => n.id === targetId)?.view.visibility,
        'visible'
      );
      assert.ok(!recorded.files[0].nodeIds.includes('injected'));
    });

    it('Undo で全ノード・全エッジの表示状態が復元される', () => {
      setViewModel(loadFixture(REAL_FIXTURE));
      const beforeNodes = visibleNodeIds(getViewModel()!);
      const beforeEdges = visibleEdgeIds(getViewModel()!);
      pushHistory();

      // ルート以外を全て非表示にする（エッジも巻き添えで hidden になる）
      const vm = getViewModel()!;
      const nonRootIds = new Set(
        vm.nodes.filter((n) => n.id !== vm.rootNodeId).map((n) => n.id)
      );
      hideNodes(vm, nonRootIds);
      pushHistory();

      assert.deepEqual(visibleNodeIds(getViewModel()!), [vm.rootNodeId]);
      assert.deepEqual(visibleEdgeIds(getViewModel()!), []);

      assert.equal(undoVM(), true);

      assert.deepEqual(visibleNodeIds(getViewModel()!), beforeNodes);
      assert.deepEqual(visibleEdgeIds(getViewModel()!), beforeEdges);
    });

    it('スナップショットへ保存・復元してもグラフ構造が保たれる', () => {
      setViewModel(loadFixture(REAL_FIXTURE));
      pushHistory();
      const targetId = pickNonRootId(getViewModel()!);
      hideNode(targetId);
      pushHistory();
      undoVM();

      const saved = getHistoryState();

      // Webview 再生成を模擬してモジュール状態を捨てる
      clearHistory();
      setViewModel(null);

      setHistoryState(saved);

      assert.equal(getHistoryState().history.length, 2);
      assert.equal(canRedo(), true);
      // Redo すると非表示にした状態へ戻れる
      assert.equal(redoVM(), true);
      assert.equal(visibilityOf(targetId), 'hidden');
    });
  });
});
