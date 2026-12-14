"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/extension.ts
var extension_exports = {};
__export(extension_exports, {
  activate: () => activate,
  deactivate: () => deactivate
});
module.exports = __toCommonJS(extension_exports);
var vscode3 = __toESM(require("vscode"));

// src/VSCodeAPIProvider.ts
var vscode = __toESM(require("vscode"));
var VSCodeAPIProvider = class _VSCodeAPIProvider {
  /**
   * カーソル位置の関数を起点に Call Hierarchy を再帰探索してコールグラフを構築する。
   *
   * 1. `vscode.prepareCallHierarchy` でルート関数を特定
   * 2. `traverse` で `outgoing` / `incoming` 方向に再帰探索
   * 3. ノード・エッジを `CallGraphData` へ正規化して返す
   *
   * @param document 起点関数が含まれるテキストドキュメント
   * @param position 起点関数のカーソル位置
   * @param options 探索方向 / 最大深さ / 引数表示の有無
   * @returns 正規化済みの {@link CallGraphData}
   * @throws カーソル位置から Call Hierarchy を取得できなかった場合
   */
  async getCallGraphData(document, position, options) {
    const rootItems = await vscode.commands.executeCommand("vscode.prepareCallHierarchy", document.uri, position);
    if (!rootItems || rootItems.length === 0) {
      throw new Error("No call hierarchy found\u2026");
    }
    const rootItem = rootItems[0];
    const rootId = _VSCodeAPIProvider.makeNodeId(rootItem);
    const nodes = /* @__PURE__ */ new Map();
    const edges = [];
    nodes.set(rootId, _VSCodeAPIProvider.toGraphNode(rootItem, true, options.showArguments));
    const visited = /* @__PURE__ */ new Set();
    const edgeKeys = /* @__PURE__ */ new Set();
    await this.traverse(rootItem, rootId, 0, options, nodes, edges, visited, edgeKeys);
    const nodesArray = Array.from(nodes.values());
    return {
      rootNodeId: rootId,
      direction: options.direction,
      nodes: nodesArray,
      edges,
      files: _VSCodeAPIProvider.groupByFile(nodesArray)
    };
  }
  /**
   * ファイル内で定義されている全関数を起点に Call Hierarchy を辿り、
   * 1 つの統合コールグラフとして返す。
   *
   * 1. `vscode.executeDocumentSymbolProvider` でファイル内シンボルを取得
   * 2. Function / Method / Constructor を平坦化して列挙
   * 3. 各関数を起点に `traverse` を共有 nodes/edges に対して回す
   *
   * @param document 対象ファイル
   * @param options 探索方向 / 最大深さ / 引数表示の有無
   * @returns 統合済みの {@link CallGraphData}
   * @throws ファイル内に Call Hierarchy 取得可能な関数が 1 つも無かった場合
   */
  async getFileCallGraphData(document, options) {
    const symbols = await vscode.commands.executeCommand(
      "vscode.executeDocumentSymbolProvider",
      document.uri
    ) ?? [];
    const functionSymbols = _VSCodeAPIProvider.flattenFunctionSymbols(symbols);
    if (functionSymbols.length === 0) {
      throw new Error("No function symbols found in this file\u2026");
    }
    const nodes = /* @__PURE__ */ new Map();
    const edges = [];
    const visited = /* @__PURE__ */ new Set();
    const edgeKeys = /* @__PURE__ */ new Set();
    let firstRootId;
    for (const sym of functionSymbols) {
      const items = await vscode.commands.executeCommand(
        "vscode.prepareCallHierarchy",
        document.uri,
        sym.selectionRange.start
      );
      if (!items || items.length === 0) {
        continue;
      }
      const rootItem = items[0];
      const rootId = _VSCodeAPIProvider.makeNodeId(rootItem);
      if (firstRootId === void 0) {
        firstRootId = rootId;
      }
      if (!nodes.has(rootId)) {
        nodes.set(rootId, _VSCodeAPIProvider.toGraphNode(rootItem, true, options.showArguments));
      }
      await this.traverse(rootItem, rootId, 0, options, nodes, edges, visited, edgeKeys);
    }
    if (firstRootId === void 0) {
      throw new Error("No call hierarchy found for any function in this file\u2026");
    }
    const nodesArray = Array.from(nodes.values());
    return {
      rootNodeId: firstRootId,
      direction: options.direction,
      nodes: nodesArray,
      edges,
      files: _VSCodeAPIProvider.groupByFile(nodesArray)
    };
  }
  /**
   * `DocumentSymbol` ツリーを再帰的に走査し、関数とみなすシンボルだけを平坦化して返す。
   * クラス配下の Method / Constructor も拾うため `children` を辿る。
   */
  static flattenFunctionSymbols(symbols) {
    const out = [];
    const walk = (list) => {
      for (const s of list) {
        if (s.kind === vscode.SymbolKind.Function || s.kind === vscode.SymbolKind.Method || s.kind === vscode.SymbolKind.Constructor) {
          out.push(s);
        }
        if (s.children && s.children.length > 0) {
          walk(s.children);
        }
      }
    };
    walk(symbols);
    return out;
  }
  /**
   * `CallHierarchyItem` からノードの一意な ID を生成する。
   * 形式は `filePath::name::line:character`。
   * 同名の関数でもファイル・位置が違えば別ノードとして扱えるようにする。
   *
   * @param item 対象の `CallHierarchyItem`
   * @returns 一意なノード ID
   */
  static makeNodeId(item) {
    return `${item.uri.fsPath}::${item.name}::${item.range.start.line}:${item.range.start.character}`;
  }
  /**
   * `CallHierarchyItem` を Webview 用の `GraphNode` に変換する。
   * `showArguments = false` のときは関数名から引数部を削る。
   *
   * @param item 変換対象の `CallHierarchyItem`
   * @param isRoot ルートノード（ユーザがカーソルを置いた起点関数）なら true
   * @param showArguments true なら引数付きの関数名をそのまま保持する
   * @returns 生成された `GraphNode`
   */
  static toGraphNode(item, isRoot, showArguments) {
    return {
      id: _VSCodeAPIProvider.makeNodeId(item),
      name: showArguments ? item.name : _VSCodeAPIProvider.stripArguments(item.name),
      filePath: item.uri.fsPath,
      line: item.selectionRange.start.line,
      character: item.selectionRange.start.character,
      kind: vscode.SymbolKind[item.kind] ?? "Unknown",
      isRoot
    };
  }
  /**
   * 関数名から引数リスト部を取り除く。
   *
   * 例: `"funcA(int x, char *y)"` → `"funcA"`
   *
   * Call Hierarchy API は言語サーバ次第で関数名に引数リストを含めて返すことがあるため、
   * 最初の `'('` より前を関数名とみなして切り出す。
   *
   * @param name 元の関数名（引数リストを含む可能性がある）
   * @returns 引数リストを除いた関数名
   */
  static stripArguments(name) {
    const idx = name.indexOf("(");
    return idx >= 0 ? name.substring(0, idx) : name;
  }
  /**
   * ノードを filePath をキーにファイル別グループへまとめる。
   * `displayName` は basename、`nodeIds` は同じファイルに属するノード ID の配列。
   *
   * @param nodes 全ノードの配列
   * @returns ファイルグループの配列
   */
  static groupByFile(nodes) {
    const map = /* @__PURE__ */ new Map();
    for (const n of nodes) {
      const arr = map.get(n.filePath) ?? [];
      arr.push(n);
      map.set(n.filePath, arr);
    }
    return Array.from(map.entries()).map(([filePath, ns]) => ({
      filePath,
      displayName: _VSCodeAPIProvider.basename(filePath),
      nodeIds: ns.map((n) => n.id)
    }));
  }
  /**
   * パス文字列からファイル名部分（basename）のみを取り出す。
   * `/` と `\` の両方に対応するのでクロスプラットフォームで動作する。
   *
   * @param p 対象のパス文字列
   * @returns 最後のセパレータ以降の部分。セパレータが無い場合は入力そのまま
   */
  static basename(p) {
    const idx = Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\"));
    return idx >= 0 ? p.substring(idx + 1) : p;
  }
  /**
   * 再帰的に Call Hierarchy を辿り、ノードとエッジを蓄積する。
   *
   * - `visited` で循環参照を抑止
   * - `edgeKeys` で重複エッジを排除
   * - `maxDepth = 0` のときは無制限探索
   * - `outgoing` は `from -> to`、`incoming` は `caller -> callee` の向きで統一してエッジを記録する
   *
   * @param item 現在探索中の `CallHierarchyItem`
   * @param itemId `makeNodeId` で生成した `item` のノード ID
   * @param depth 現在の探索深さ（ルート = 0）
   * @param options 探索オプション（方向・最大深さ・引数表示）
   * @param nodes 蓄積先のノードマップ（破壊的に更新される）
   * @param edges 蓄積先のエッジ配列（破壊的に更新される）
   * @param visited 既訪問ノード ID の集合（循環防止用）
   * @param edgeKeys 既登録エッジキー `from->to` の集合（重複防止用）
   */
  async traverse(item, itemId, depth, options, nodes, edges, visited, edgeKeys) {
    if (visited.has(itemId)) {
      return;
    }
    visited.add(itemId);
    if (options.maxDepth > 0 && depth >= options.maxDepth) {
      return;
    }
    if (options.direction === "outgoing") {
      const outgoing = await vscode.commands.executeCommand("vscode.provideOutgoingCalls", item);
      if (!outgoing) {
        return;
      }
      for (const call of outgoing) {
        const targetItem = call.to;
        const targetId = _VSCodeAPIProvider.makeNodeId(targetItem);
        if (!nodes.has(targetId)) {
          nodes.set(targetId, _VSCodeAPIProvider.toGraphNode(targetItem, false, options.showArguments));
        }
        const edgeKey = `${itemId}->${targetId}`;
        if (!edgeKeys.has(edgeKey)) {
          edgeKeys.add(edgeKey);
          edges.push({ from: itemId, to: targetId });
        }
        await this.traverse(targetItem, targetId, depth + 1, options, nodes, edges, visited, edgeKeys);
      }
    } else {
      const incoming = await vscode.commands.executeCommand("vscode.provideIncomingCalls", item);
      if (!incoming) {
        return;
      }
      for (const call of incoming) {
        const callerItem = call.from;
        const callerId = _VSCodeAPIProvider.makeNodeId(callerItem);
        if (!nodes.has(callerId)) {
          nodes.set(callerId, _VSCodeAPIProvider.toGraphNode(callerItem, false, options.showArguments));
        }
        const edgeKey = `${callerId}->${itemId}`;
        if (!edgeKeys.has(edgeKey)) {
          edgeKeys.add(edgeKey);
          edges.push({ from: callerId, to: itemId });
        }
        await this.traverse(callerItem, callerId, depth + 1, options, nodes, edges, visited, edgeKeys);
      }
    }
  }
};

// src/WebviewManager.ts
var vscode2 = __toESM(require("vscode"));
var path = __toESM(require("path"));
var fs = __toESM(require("fs"));
var WebviewManager = class _WebviewManager {
  /**
   * @param context 拡張機能コンテキスト（extensionPath と subscriptions の取得用）
   * @param onRequestGraphFromNode Webview から `requestGraphFromNode` メッセージが来た時のハンドラ
   */
  constructor(context, onRequestGraphFromNode) {
    this.context = context;
    this.onRequestGraphFromNode = onRequestGraphFromNode;
  }
  static {
    this.viewType = "CallGraphNavi.graph";
  }
  /**
   * WebviewPanelを新規作成しグラフ描画を要求する。
   * パネルが未生成なら新規作成し、既存パネルがあれば再利用して reveal する。
   * 毎回 `updateGraph` メッセージを postMessage してグラフを差し替える。
   *
   * @param data 表示する `CallGraphData`
   */
  updateWebview(graphData, extensionOptions) {
    const viewStyle = this.panel ? vscode2.ViewColumn.Active : vscode2.ViewColumn.Beside;
    this.panel = vscode2.window.createWebviewPanel(
      _WebviewManager.viewType,
      "Call Graph Navi",
      // TODO:タブ名改善
      viewStyle,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [
          vscode2.Uri.file(path.join(this.context.extensionPath, "media")),
          vscode2.Uri.file(path.join(this.context.extensionPath, "out"))
        ]
      }
    );
    this.panel.webview.html = this.getHtml(this.panel.webview);
    this.panel.onDidDispose(() => {
      this.panel = void 0;
    });
    this.panel.webview.onDidReceiveMessage(async (message) => {
      if (message?.type === "requestGraphFromNode") {
        await this.onRequestGraphFromNode(message);
      } else if (message?.type === "nodeClick") {
        await this.openSource(message.filePath, message.line, message.character);
      } else if (message?.type === "exportPlantUml") {
        await this.exportPlantUml(message.text);
      } else if (message?.type === "exportSvg") {
        await this.exportSvg(message.svgText);
      } else if (message?.type === "exportPng") {
        await this.exportPng(message.pngDataUrl);
      }
    });
    const updateGraphMessage = { type: "updateGraph", graphData, extensionOptions };
    this.panel.webview.postMessage(updateGraphMessage);
  }
  /**
   * Webviewからのコールバック処理：エディタ上での指定箇所の表示
   * 指定位置のソースコードをエディタで開き、カーソルを合わせて中央にスクロールする。
   * Webview で `Shift+クリック` されたときの処理に使われる。
   *
   * @param filePath 開きたいファイルの絶対パス
   * @param line カーソルを合わせる行（0-origin）
   * @param character カーソルを合わせる桁（0-origin）
   */
  async openSource(filePath, line, character) {
    try {
      const uri = vscode2.Uri.file(filePath);
      const doc = await vscode2.workspace.openTextDocument(uri);
      const editor = await vscode2.window.showTextDocument(
        doc,
        vscode2.ViewColumn.One
      );
      const pos = new vscode2.Position(line, character);
      editor.selection = new vscode2.Selection(pos, pos);
      editor.revealRange(
        new vscode2.Range(pos, pos),
        vscode2.TextEditorRevealType.InCenter
      );
    } catch (err) {
      vscode2.window.showErrorMessage(
        `Failed to open ${filePath}: ${err.message}`
      );
    }
  }
  async exportPng(pngDataUrl) {
    const uri = await vscode2.window.showSaveDialog({
      filters: { "PNG Image": ["png"] },
      defaultUri: vscode2.Uri.file("call-graph.png")
    });
    if (!uri) {
      return;
    }
    const base64 = pngDataUrl.replace(/^data:image\/png;base64,/, "");
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    await vscode2.workspace.fs.writeFile(uri, bytes);
    vscode2.window.showInformationMessage("PNG exported.");
  }
  async exportSvg(svgText) {
    const uri = await vscode2.window.showSaveDialog({
      filters: { "SVG Image": ["svg"] },
      defaultUri: vscode2.Uri.file("call-graph.svg")
    });
    if (!uri) {
      return;
    }
    await vscode2.workspace.fs.writeFile(uri, new TextEncoder().encode(svgText));
    vscode2.window.showInformationMessage("SVG exported.");
  }
  /**
   * Webviewからのコールバック処理：PlantUMLテキストをクリップボードにコピーする
   *
   * @param umltext エクスポートするPlantUMLテキスト（Webview側で成形済み）
   */
  async exportPlantUml(umltext) {
    await vscode2.env.clipboard.writeText(umltext);
    vscode2.window.showInformationMessage("PlantUML copied to clipboard.");
  }
  /**
   * Webview に読み込ませる HTML を生成する。
   * `media/graph.html` をテンプレートとして読み込み、CSS / JS の URI と CSP nonce を差し込む。
   *
   * @param webview 対象の `Webview`（リソース URI 変換と cspSource 取得に使う）
   * @returns プレースホルダが解決済みの完成 HTML 文字列
   */
  getHtml(webview) {
    const mediaPath = path.join(this.context.extensionPath, "media");
    const htmlPath = path.join(mediaPath, "graph.html");
    let html = fs.readFileSync(htmlPath, "utf8");
    const cssUri = webview.asWebviewUri(
      vscode2.Uri.file(path.join(mediaPath, "graph.css"))
    );
    const dagreUri = webview.asWebviewUri(
      vscode2.Uri.file(path.join(mediaPath, "dagre.min.js"))
    );
    const jsUri = webview.asWebviewUri(
      vscode2.Uri.file(path.join(mediaPath, "graph.js"))
    );
    const nonce = _WebviewManager.getNonce();
    html = html.replace(/{{cspSource}}/g, webview.cspSource).replace(/{{nonce}}/g, nonce).replace(/{{cssUri}}/g, cssUri.toString()).replace(/{{dagreUri}}/g, dagreUri.toString()).replace(/{{jsUri}}/g, jsUri.toString());
    return html;
  }
  /**
   * CSP で使うランダムな nonce 文字列（英数 32 文字）を生成する。
   * Webview にロードされるインラインスクリプトの許可に使う。
   *
   * @returns 長さ 32 のランダム英数文字列
   */
  static getNonce() {
    let text = "";
    const possible = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    for (let i = 0; i < 32; i++) {
      text += possible.charAt(Math.floor(Math.random() * possible.length));
    }
    return text;
  }
};

// src/shared/version.ts
function compareVersions(a, b) {
  const pa = a.split(".").map(toNumber);
  const pb = b.split(".").map(toNumber);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}
function toNumber(part) {
  const n = parseInt(part, 10);
  return Number.isNaN(n) ? 0 : n;
}
function selectMigrations(migrations, prev, current) {
  if (prev === void 0) {
    return [];
  }
  return migrations.filter(
    (m) => compareVersions(prev, m.version) < 0 && compareVersions(m.version, current) <= 0
  ).sort((x, y) => compareVersions(x.version, y.version));
}

// src/versionMigration.ts
var LAST_RUN_VERSION_KEY = "lastRunVersion";
var MIGRATIONS = [];
async function runVersionMigrations(context) {
  try {
    context.globalState.setKeysForSync([LAST_RUN_VERSION_KEY]);
    const current = context.extension.packageJSON.version;
    const prev = context.globalState.get(LAST_RUN_VERSION_KEY);
    if (prev !== void 0 && compareVersions(prev, current) === 0) {
      return;
    }
    for (const migration of selectMigrations(MIGRATIONS, prev, current)) {
      await migration.run(prev, context);
    }
    await context.globalState.update(LAST_RUN_VERSION_KEY, current);
  } catch (err) {
    console.error("[CallGraphNavi] Version migration failed:", err);
  }
}

// src/extension.ts
async function activate(context) {
  await runVersionMigrations(context);
  const provider = new VSCodeAPIProvider();
  const webviewManager = new WebviewManager(
    context,
    async (message) => {
      await showGraphFromWebview(
        // webviewからのグラフ描画コールバック登録
        message.filePath,
        message.line,
        message.character,
        message.direction
      );
    }
  );
  context.subscriptions.push(
    vscode3.commands.registerCommand(
      "CallGraphNavi.showOutgoing",
      () => showGraphFromEditer("outgoing")
    ),
    vscode3.commands.registerCommand(
      "CallGraphNavi.showIncoming",
      () => showGraphFromEditer("incoming")
    )
    // vscode.commands.registerCommand('CallGraphNavi.showFileOutgoing', () =>
    //   showFileGraphFromEditer('outgoing')
    // ),
    // vscode.commands.registerCommand('CallGraphNavi.showFileIncoming', () =>
    //   showFileGraphFromEditer('incoming')
    // )
  );
  const showGraphFromEditer = async (direction) => {
    const editor = vscode3.window.activeTextEditor;
    if (!editor) {
      vscode3.window.showWarningMessage("No active editor.");
      return;
    }
    try {
      await showGraphCommon(
        editor.document,
        editor.selection.active,
        direction
      );
    } catch (err) {
      vscode3.window.showErrorMessage(
        `Call Graph Navi: ${err.message}`
      );
    }
  };
  const showFileGraphFromEditer = async (direction) => {
    const editor = vscode3.window.activeTextEditor;
    if (!editor) {
      vscode3.window.showWarningMessage("No active editor.");
      return;
    }
    try {
      await showFileGraphCommon(editor.document, direction);
    } catch (err) {
      vscode3.window.showErrorMessage(
        `Call Graph Navi: ${err.message}`
      );
    }
  };
  const showGraphFromWebview = async (filePath, line, character, direction) => {
    try {
      const uri = vscode3.Uri.file(filePath);
      const document = await vscode3.workspace.openTextDocument(uri);
      const position = new vscode3.Position(line, character);
      await showGraphCommon(document, position, direction);
    } catch (err) {
      vscode3.window.showErrorMessage(
        `Call Graph Navi: ${err.message}`
      );
    }
  };
  const showGraphCommon = async (document, position, direction) => {
    const config = vscode3.workspace.getConfiguration("CallGraphNavi");
    const maxDepth = config.get("maxDepth", 0);
    const showArguments = config.get("showArguments", false);
    const graphOrientation = config.get("graphOrientation", "Vertical");
    const pngExportScale = config.get("pngExportScale", "4x");
    const options = { direction, maxDepth, showArguments, graphOrientation, pngExportScale };
    await vscode3.window.withProgress(
      {
        location: vscode3.ProgressLocation.Notification,
        title: `Building ${direction} call graph...`,
        cancellable: false
      },
      async () => {
        const data = await provider.getCallGraphData(document, position, options);
        webviewManager.updateWebview(data, options);
      }
    );
  };
  const showFileGraphCommon = async (document, direction) => {
    const config = vscode3.workspace.getConfiguration("CallGraphNavi");
    const maxDepth = config.get("maxDepth", 0);
    const showArguments = config.get("showArguments", false);
    const graphOrientation = config.get("graphOrientation", "Vertical");
    const pngExportScale = config.get("pngExportScale", "4x");
    const options = { direction, maxDepth, showArguments, graphOrientation, pngExportScale };
    await vscode3.window.withProgress(
      {
        location: vscode3.ProgressLocation.Notification,
        title: `Building file ${direction} call graph...`,
        cancellable: false
      },
      async () => {
        const data = await provider.getFileCallGraphData(document, options);
        webviewManager.updateWebview(data, options);
      }
    );
  };
}
function deactivate() {
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  activate,
  deactivate
});
