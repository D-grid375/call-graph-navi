/**
 * @abstract
 * グラフ描画（`renderGraph`）の回帰テスト。
 *
 * jsdom 上で実際の `media/graph.html` と `media/dagre.min.js` を使い、
 * Webview と同じ経路で SVG を生成して検証する。
 *
 * ## テスト対象の範囲
 *
 * 直接呼ぶのは `renderGraph` のみだが、`renderGraph` は内部で
 * `renderInfoTree` を呼ぶため（`renderGraph.ts` 参照）、
 * Info タブの描画結果もこのファイルで併せて検証している。
 *
 * なお、その上位の `renderViewport`（`render.ts`）は対象外。
 * あちらは `getViewModel()` でグローバル状態を読むため、
 * 入力を静的に与えるこのテストの方針と合わない。
 *
 * ## 入力の与え方
 *
 * `renderGraph` は「ViewModel を入力に SVG を出力する」関数なので、
 * 入力は `hideNodes` などの ViewModel 操作を経ず静的に組み立てる。
 * ViewModel 側の操作結果は `viewModel.test.ts` で検証する。
 *
 * ## 検証方法
 *
 * 2 通りを併用する。
 * - 構造の検証：ノード数・ID・クラス・相対位置など。壊れにくく意図が読める
 * - スナップショット：SVG 全文。意図しない変更を漏らさず検出できる
 */

import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';

import type { GraphViewModel } from '../WebviewController/viewmodel/viewModel';
import {
  getViewportHtml,
  loadRenderModules,
  setupDom,
} from './helpers/setupDom';
import { assertMatchesSnapshot } from './helpers/snapshot';
import { hasFixture, loadFixture } from './helpers/fixture';

/** 実データから採取した ViewModel のフィクスチャ名 */
const REAL_FIXTURE = 'real-graph';

/**
 * 描画対象のモジュール群。
 * DOM 準備後でないと読み込めないため `beforeEach` で差し替える。
 */
let mod: ReturnType<typeof loadRenderModules>;

/** テスト用ノードの指定 */
interface NodeSpec {
  id: string;
  filePath: string;
  visibility?: 'visible' | 'hidden';
  searchHit?: boolean;
  searchSelect?: boolean;
}

/** テスト用エッジの指定 */
interface EdgeSpec {
  from: string;
  to: string;
  visibility?: 'visible' | 'hidden';
}

/**
 * `renderGraph` の入力となる ViewModel を直接組み立てる。
 * incoming グラフを想定し、エッジは `caller -> callee` の向き。
 */
function makeViewModel(
  nodeSpecs: NodeSpec[],
  edgeSpecs: EdgeSpec[]
): GraphViewModel {
  const filePaths = [...new Set(nodeSpecs.map((n) => n.filePath))];

  return {
    rootNodeId: 'main',
    direction: 'incoming',
    nodes: nodeSpecs.map((spec) => ({
      id: spec.id,
      name: spec.id,
      filePath: spec.filePath,
      line: 0,
      character: 0,
      kind: 'function',
      isRoot: spec.id === 'main',
      view: {
        visibility: spec.visibility ?? 'visible',
        searchHit: spec.searchHit ?? false,
        searchSelect: spec.searchSelect ?? false,
      },
    })),
    edges: edgeSpecs.map((spec) => ({
      id: `${spec.from}->${spec.to}`,
      from: spec.from,
      to: spec.to,
      view: { visibility: spec.visibility ?? 'visible' },
    })),
    files: filePaths.map((filePath) => ({
      filePath,
      displayName: filePath.split('/').pop() ?? filePath,
      nodeIds: nodeSpecs
        .filter((n) => n.filePath === filePath)
        .map((n) => n.id),
    })),
  };
}

/**
 * 既定の構成（2 ファイル・3 ノードの直列呼び出し）を作る。
 *
 *   b.c:  deep ─┐
 *   a.c:        helper ─┐
 *   a.c:                main(root)
 */
function makeLinearViewModel(): GraphViewModel {
  return makeViewModel(
    [
      { id: 'main', filePath: '/p/a.c' },
      { id: 'helper', filePath: '/p/a.c' },
      { id: 'deep', filePath: '/p/b.c' },
    ],
    [
      { from: 'helper', to: 'main' },
      { from: 'deep', to: 'helper' },
    ]
  );
}

/** 描画済み SVG から `data-node-id` の一覧を得る */
function renderedNodeIds(): string[] {
  return [...document.querySelectorAll('.func-node')]
    .map((el) => el.getAttribute('data-node-id') ?? '')
    .sort();
}

/** 描画済み SVG から `data-edge-id` の一覧を得る */
function renderedEdgeIds(): string[] {
  return [...document.querySelectorAll('.edge')]
    .map((el) => el.getAttribute('data-edge-id') ?? '')
    .sort();
}

/** 描画済み SVG からファイルグループのパス一覧を得る */
function renderedFilePaths(): string[] {
  return [...document.querySelectorAll('.file-group')]
    .map((el) => el.getAttribute('data-file-path') ?? '')
    .sort();
}

/** 指定ノードの矩形 y 座標を得る（垂直方向の並び順を確認するため） */
function nodeY(nodeId: string): number {
  const rect = document.querySelector(
    `.func-node[data-node-id="${nodeId}"] > rect`
  );
  assert.ok(rect, `ノード ${nodeId} が描画されていません`);
  return Number(rect.getAttribute('y'));
}

describe('renderGraph', () => {
  beforeEach(() => {
    // テストごとに DOM を作り直し、前のテストの描画結果を持ち越さない
    setupDom();
    mod = loadRenderModules();
  });

  describe('基本的な描画', () => {
    it('全ノード・全エッジ・ファイルグループが描画される', () => {
      mod.renderGraph(makeLinearViewModel(), true);

      assert.deepEqual(renderedNodeIds(), ['deep', 'helper', 'main']);
      assert.deepEqual(renderedEdgeIds(), ['deep->helper', 'helper->main']);
      assert.deepEqual(renderedFilePaths(), ['/p/a.c', '/p/b.c']);
    });

    it('ノードラベルに関数名が表示される', () => {
      mod.renderGraph(makeLinearViewModel(), true);

      const label = document.querySelector(
        '.func-node[data-node-id="helper"] > text'
      );
      assert.equal(label?.textContent, 'helper');
    });

    it('ルートノードには root クラスが付く', () => {
      mod.renderGraph(makeLinearViewModel(), true);

      const root = document.querySelector('.func-node[data-node-id="main"]');
      assert.ok(root?.classList.contains('root'));

      const other = document.querySelector('.func-node[data-node-id="helper"]');
      assert.ok(!other?.classList.contains('root'));
    });

    it('ルート以外のノードには × ボタンが描画される', () => {
      mod.renderGraph(makeLinearViewModel(), true);

      const rootButton = document.querySelector(
        '.func-node[data-node-id="main"] .node-remove-button'
      );
      const otherButton = document.querySelector(
        '.func-node[data-node-id="helper"] .node-remove-button'
      );
      assert.equal(rootButton, null, 'ルートには × ボタンを出さない');
      assert.ok(otherButton, 'ルート以外には × ボタンを出す');
    });

    it('incoming では呼び出し元が上、ルートが下に配置される', () => {
      mod.renderGraph(makeLinearViewModel(), true);

      // deep -> helper -> main の順に下がっていく
      assert.ok(
        nodeY('deep') < nodeY('helper'),
        `deep(${nodeY('deep')}) は helper(${nodeY('helper')}) より上`
      );
      assert.ok(
        nodeY('helper') < nodeY('main'),
        `helper(${nodeY('helper')}) は main(${nodeY('main')}) より上`
      );
    });
  });

  describe('hidden 状態の描画', () => {
    it('hidden のノードは描画されない', () => {
      const vm = makeViewModel(
        [
          { id: 'main', filePath: '/p/a.c' },
          { id: 'helper', filePath: '/p/a.c', visibility: 'hidden' },
        ],
        [{ from: 'helper', to: 'main', visibility: 'hidden' }]
      );

      mod.renderGraph(vm, true);

      assert.deepEqual(renderedNodeIds(), ['main']);
    });

    it('hidden のエッジは描画されない', () => {
      const vm = makeViewModel(
        [
          { id: 'main', filePath: '/p/a.c' },
          { id: 'helper', filePath: '/p/a.c' },
        ],
        [{ from: 'helper', to: 'main', visibility: 'hidden' }]
      );

      mod.renderGraph(vm, true);

      // ノードは両方描画されるが、エッジは出ない
      assert.deepEqual(renderedNodeIds(), ['helper', 'main']);
      assert.deepEqual(renderedEdgeIds(), []);
    });

    it('表示中ノードが 1 つも無いファイルはグループごと描画されない', () => {
      const vm = makeViewModel(
        [
          { id: 'main', filePath: '/p/a.c' },
          { id: 'deep', filePath: '/p/b.c', visibility: 'hidden' },
        ],
        []
      );

      mod.renderGraph(vm, true);

      assert.deepEqual(renderedFilePaths(), ['/p/a.c']);
    });
  });

  describe('検索状態の描画', () => {
    it('searchHit が立つノードに search-hit クラスが付く', () => {
      const vm = makeViewModel(
        [
          { id: 'main', filePath: '/p/a.c' },
          { id: 'helper', filePath: '/p/a.c', searchHit: true },
          { id: 'deep', filePath: '/p/b.c', searchHit: true },
        ],
        [
          { from: 'helper', to: 'main' },
          { from: 'deep', to: 'helper' },
        ]
      );

      mod.renderGraph(vm, true);

      const hits = [...document.querySelectorAll('.func-node.search-hit')]
        .map((el) => el.getAttribute('data-node-id'))
        .sort();
      assert.deepEqual(hits, ['deep', 'helper']);
    });

    it('searchSelect が立つノードに search-select クラスが付く', () => {
      const vm = makeViewModel(
        [
          { id: 'main', filePath: '/p/a.c' },
          { id: 'helper', filePath: '/p/a.c', searchHit: true },
          {
            id: 'deep',
            filePath: '/p/b.c',
            searchHit: true,
            searchSelect: true,
          },
        ],
        [
          { from: 'helper', to: 'main' },
          { from: 'deep', to: 'helper' },
        ]
      );

      mod.renderGraph(vm, true);

      const selected = [...document.querySelectorAll('.func-node.search-select')]
        .map((el) => el.getAttribute('data-node-id'));
      assert.deepEqual(selected, ['deep']);
    });
  });

  // renderGraph が内部で renderInfoTree を呼ぶため、ここで併せて検証する
  describe('Info ツリーの描画', () => {
    it('ファイルとノードの行が生成される', () => {
      mod.renderGraph(makeLinearViewModel(), true);

      // ファイル 2 + ノード 3 = 5 行
      assert.equal(document.querySelectorAll('.info-tree-row').length, 5);
    });

    it('ルートノードには目玉マークが付かない', () => {
      mod.renderGraph(makeLinearViewModel(), true);

      const rootLabel = document.querySelector(
        '.info-tree-label-node[data-node-id="main"]'
      );
      const rootRow = rootLabel?.closest('.info-tree-row');
      assert.ok(
        rootRow?.querySelector('.info-tree-checkbox-spacer'),
        'ルートノードにはスペーサーが入る'
      );
      assert.equal(
        rootRow?.querySelector('.info-tree-checkbox-node'),
        null,
        'ルートノードには目玉マークを出さない'
      );
    });

    it('ルート以外のノードには目玉マークが付く', () => {
      mod.renderGraph(makeLinearViewModel(), true);

      const label = document.querySelector(
        '.info-tree-label-node[data-node-id="helper"]'
      );
      const row = label?.closest('.info-tree-row');
      assert.ok(row?.querySelector('.info-tree-checkbox-node'));
    });

    it('サマリーに表示中ノード数が反映される', () => {
      const vm = makeViewModel(
        [
          { id: 'main', filePath: '/p/a.c' },
          { id: 'helper', filePath: '/p/a.c', visibility: 'hidden' },
          { id: 'deep', filePath: '/p/b.c', visibility: 'hidden' },
        ],
        []
      );

      mod.renderGraph(vm, true);

      assert.match(
        document.getElementById('info-summary-text')?.textContent ?? '',
        /Visible Nodes: 1\/3/
      );
    });
  });

  describe('スナップショット', () => {
    it('直列 3 ノードの描画結果が変わらない', () => {
      mod.renderGraph(makeLinearViewModel(), true);

      assertMatchesSnapshot('linear-3nodes', getViewportHtml());
    });

    it('分岐を含む描画結果が変わらない', () => {
      const vm = makeViewModel(
        [
          { id: 'main', filePath: '/p/a.c' },
          { id: 'helper', filePath: '/p/a.c' },
          { id: 'deep', filePath: '/p/b.c' },
        ],
        [
          { from: 'helper', to: 'main' },
          { from: 'deep', to: 'main' },
          { from: 'deep', to: 'helper' },
        ]
      );

      mod.renderGraph(vm, true);

      assertMatchesSnapshot('branched-3nodes', getViewportHtml());
    });

    it('一部が hidden の描画結果が変わらない', () => {
      const vm = makeViewModel(
        [
          { id: 'main', filePath: '/p/a.c' },
          { id: 'helper', filePath: '/p/a.c', visibility: 'hidden' },
          { id: 'deep', filePath: '/p/b.c', visibility: 'hidden' },
        ],
        [
          { from: 'helper', to: 'main', visibility: 'hidden' },
          { from: 'deep', to: 'helper', visibility: 'hidden' },
        ]
      );

      mod.renderGraph(vm, true);

      assertMatchesSnapshot('with-hidden', getViewportHtml());
    });
  });

  /**
   * 実際にツールを動かして採取した ViewModel での検証。
   *
   * 手組みでは再現しにくい規模・構造（深い階層、循環、多数のファイル）を
   * 対象にする。フィクスチャが未採取ならスキップする。
   * 採取手順は `src/test/fixtures/README.md` を参照。
   */
  describe('実データでの描画', { skip: !hasFixture(REAL_FIXTURE) }, () => {
    it('描画が例外なく完了し、全ノードが SVG に出力される', () => {
      const vm = loadFixture(REAL_FIXTURE);
      const visibleIds = vm.nodes
        .filter((n) => n.view.visibility === 'visible')
        .map((n) => n.id)
        .sort();

      mod.renderGraph(vm, true);

      assert.deepEqual(renderedNodeIds(), visibleIds);
    });

    it('描画結果が変わらない', () => {
      mod.renderGraph(loadFixture(REAL_FIXTURE), true);

      assertMatchesSnapshot(REAL_FIXTURE, getViewportHtml());
    });
  });
});
