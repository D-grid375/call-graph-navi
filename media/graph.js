"use strict";
(() => {
  // src/WebviewController/dom/dom.ts
  var svg = document.getElementById("graph");
  var viewport = document.getElementById("viewport");
  var tooltip = document.getElementById("tooltip");
  var contextMenu = document.getElementById("node-context-menu");
  var contextMenuOutgoing = document.getElementById("node-context-menu-outgoing");
  var contextMenuIncoming = document.getElementById("node-context-menu-incoming");
  var contextMenuShowPathToRoot = document.getElementById("node-context-menu-show-path-to-root");
  var info = document.getElementById("info");
  var infoSummaryText = document.getElementById("info-summary-text");
  var infoToggle = document.getElementById("info-toggle");
  var infoTree = document.getElementById("info-tree");
  var btnReset = document.getElementById("btn-reset");
  var btnShowAll = document.getElementById("btn-show-all");
  var btnUndo = document.getElementById("btn-undo");
  var btnRedo = document.getElementById("btn-redo");
  var btnHideAll = document.getElementById("btn-hide-all");
  var btnExport = document.getElementById("btn-export");
  var exportMenu = document.getElementById("export-menu");
  var btnExportPlantUml = document.getElementById("btn-export-plantuml");
  var btnExportSvg = document.getElementById("btn-export-svg");
  var btnExportPng = document.getElementById("btn-export-png");
  var searchInput = document.getElementById("search-input");
  var btnSearchPrev = document.getElementById("btn-search-prev");
  var btnSearchNext = document.getElementById("btn-search-next");
  var searchIndicator = document.getElementById("search-indicator");

  // src/WebviewController/common/vscodeAPI.ts
  var vscode = acquireVsCodeApi();

  // src/WebviewController/settings/settings.ts
  var currentOptions;
  function updateExtensionOptions(options) {
    currentOptions = options;
  }
  function getExtensionOptions() {
    return currentOptions;
  }
  function getGraphOrientation() {
    const option = getExtensionOptions().graphOrientation;
    if (option != null) {
      return option;
    } else {
      return "TB";
    }
  }
  function getPngExportScale() {
    const PNG_EXPORT_SCALE_DEFAULT = 4;
    const PNG_EXPORT_SCALE_MAP = {
      "1x": 1,
      "2x": 2,
      "4x": 4,
      "8x": 8
    };
    const option = getExtensionOptions().pngExportScale;
    return PNG_EXPORT_SCALE_MAP[option] ?? PNG_EXPORT_SCALE_DEFAULT;
  }

  // src/WebviewController/transformView/transformView.ts
  var INITIAL_OFFSET_X = 12;
  var INITIAL_OFFSET_Y = 52;
  var currentTransform = {
    x: INITIAL_OFFSET_X,
    y: INITIAL_OFFSET_Y,
    scale: 1
  };
  var persistStateCallback;
  var layoutPositions = /* @__PURE__ */ new Map();
  function setTransformPersistStateCallback(callback) {
    persistStateCallback = callback;
  }
  function getTransform() {
    return currentTransform;
  }
  function setTransform(t) {
    currentTransform = t;
    persistStateCallback?.();
    viewport.setAttribute(
      "transform",
      `translate(${currentTransform.x},${currentTransform.y}) scale(${currentTransform.scale})`
    );
  }
  function getLayoutPosition(nodeId) {
    return layoutPositions.get(nodeId);
  }
  function setLayoutPositions(positions) {
    layoutPositions = positions;
  }
  function resetView() {
    setTransform({ x: INITIAL_OFFSET_X, y: INITIAL_OFFSET_Y, scale: 1 });
  }
  function centerOnNode(nodeId) {
    const pos = getLayoutPosition(nodeId);
    if (!pos) {
      return;
    }
    const rect = svg.getBoundingClientRect();
    const { scale } = getTransform();
    setTransform({
      x: rect.width / 2 - pos.x * scale,
      y: rect.height / 2 - pos.y * scale,
      scale
    });
  }

  // src/WebviewController/viewmodel/viewModel.ts
  var currentGraphViewModel = null;
  var persistStateCallback2;
  function setViewModelPersistStateCallback(callback) {
    persistStateCallback2 = callback;
  }
  function getViewModel() {
    return currentGraphViewModel;
  }
  function setViewModel(vm) {
    currentGraphViewModel = vm;
    persistStateCallback2?.();
  }
  function createGraphViewModel(data) {
    return {
      rootNodeId: data.rootNodeId,
      direction: data.direction,
      files: data.files.map((file) => ({ ...file })),
      nodes: data.nodes.map((node) => ({
        ...node,
        view: {
          visibility: "visible",
          searchSelect: false,
          searchHit: false
        }
      })),
      edges: data.edges.map((edge) => ({
        id: `${edge.from}->${edge.to}`,
        from: edge.from,
        to: edge.to,
        view: {
          visibility: "visible"
        }
      }))
    };
  }
  function updateSearchHitNodes(vm, targetIds) {
    const hitSet = new Set(targetIds);
    let changed = false;
    for (const node of vm.nodes) {
      const searchHit = node.view.visibility === "visible" && hitSet.has(node.id);
      if (node.view.searchHit !== searchHit) {
        node.view.searchHit = searchHit;
        changed = true;
      }
    }
    return changed;
  }
  function updateSearchSelectNode(vm, targetNodeId) {
    let changed = false;
    for (const node of vm.nodes) {
      const searchSelect = node.view.visibility === "visible" && node.id === targetNodeId;
      if (node.view.searchSelect !== searchSelect) {
        node.view.searchSelect = searchSelect;
        changed = true;
      }
    }
    return changed;
  }
  function unhideFile(vm, filePath) {
    const unhideNodeIds = getNodeIdsFromFilePath(vm, filePath);
    if (unhideNodeIds.size === 0) {
      return;
    }
    for (const nodeId of unhideNodeIds) {
      unhideNode(vm, nodeId);
    }
  }
  function unhideNode(vm, nodeId) {
    for (const node of vm.nodes) {
      if (nodeId === node.id) {
        node.view.visibility = "visible";
      }
    }
    const incomingEdges = vm.direction === "incoming" ? vm.edges.filter((edge) => edge.to === nodeId) : vm.edges.filter((edge) => edge.from === nodeId);
    for (const edge of incomingEdges) {
      const targetNode = vm.direction === "incoming" ? vm.nodes.find((node) => node.id === edge.from) : vm.nodes.find((node) => node.id === edge.to);
      if (targetNode && targetNode.view.visibility === "visible") {
        edge.view.visibility = "visible";
      }
    }
    const matchingEdges = vm.direction === "incoming" ? vm.edges.filter((edge) => edge.from === nodeId) : vm.edges.filter((edge) => edge.to === nodeId);
    for (const edge of matchingEdges) {
      edge.view.visibility = "visible";
      const targetNode = vm.direction === "incoming" ? vm.nodes.find((node) => node.id === edge.to) : vm.nodes.find((node) => node.id === edge.from);
      if (targetNode && targetNode.view.visibility === "hidden") {
        unhideNode(vm, targetNode.id);
      }
    }
  }
  function hideFile(vm, filePath) {
    const targetNodeIds = getNodeIdsFromFilePath(vm, filePath);
    if (targetNodeIds.size === 0 || targetNodeIds.has(vm.rootNodeId)) {
      return;
    }
    hideNodes(vm, targetNodeIds);
  }
  function hideNodes(vm, nodeIds) {
    for (const node of vm.nodes) {
      if (nodeIds.has(node.id)) {
        node.view.visibility = "hidden";
        node.view.searchSelect = false;
      }
    }
    for (const edge of vm.edges) {
      if (nodeIds.has(edge.from) || nodeIds.has(edge.to)) {
        edge.view.visibility = "hidden";
      }
    }
  }
  function hideUnreachableNodes(vm) {
    const rootNode = vm.nodes.find((node) => node.id === vm.rootNodeId);
    if (!rootNode || rootNode.view.visibility !== "visible") {
      return;
    }
    const reachableNodeIds = collectVisibleReachableNodes(vm.rootNodeId, vm, "default");
    for (const node of vm.nodes) {
      if (!reachableNodeIds.has(node.id)) {
        node.view.visibility = "hidden";
        node.view.searchSelect = false;
      }
    }
    for (const edge of vm.edges) {
      if (!reachableNodeIds.has(edge.from) || !reachableNodeIds.has(edge.to)) {
        edge.view.visibility = "hidden";
      }
    }
  }
  function collectVisibleReachableNodes(startId, vm, direction) {
    const visibleNodeIds = new Set(
      vm.nodes.filter((node) => node.view.visibility === "visible").map((node) => node.id)
    );
    const visibleEdges = vm.edges.filter(
      (edge) => edge.view.visibility === "visible" && visibleNodeIds.has(edge.from) && visibleNodeIds.has(edge.to)
    );
    var resolvedDirection;
    if (direction === "default") {
      resolvedDirection = vm.direction === "incoming" ? "reverse" : "forward";
    } else {
      resolvedDirection = direction;
    }
    return collectReachableNodes(startId, visibleEdges, resolvedDirection);
  }
  function collectReachableNodes(startId, edges, direction) {
    const adjacency = buildAdjacencyMap(edges, direction);
    const visited = /* @__PURE__ */ new Set();
    const stack = [startId];
    while (stack.length > 0) {
      const current = stack.pop();
      if (visited.has(current)) {
        continue;
      }
      visited.add(current);
      const neighbors = adjacency.get(current) ?? [];
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor)) {
          stack.push(neighbor);
        }
      }
    }
    return visited;
  }
  function buildAdjacencyMap(edges, direction) {
    const adjacency = /* @__PURE__ */ new Map();
    for (const edge of edges) {
      const from = direction === "forward" ? edge.from : edge.to;
      const to = direction === "forward" ? edge.to : edge.from;
      if (!adjacency.has(from)) {
        adjacency.set(from, []);
      }
      adjacency.get(from).push(to);
    }
    return adjacency;
  }
  function getNodeIdsFromFilePath(vm, filePath) {
    const file = vm.files.find((item) => item.filePath === filePath);
    if (file) {
      return new Set(file.nodeIds);
    }
    return new Set(
      vm.nodes.filter((node) => node.filePath === filePath).map((node) => node.id)
    );
  }

  // src/WebviewController/viewmodel/viewModelHistory.ts
  var HISTORY_LIMIT = 50;
  var history = [];
  var index = -1;
  var historyChangeCallback;
  function setHistoryChangeCallback(callback) {
    historyChangeCallback = callback;
  }
  var persistStateCallback3;
  function setHistoryPersistStateCallback(callback) {
    persistStateCallback3 = callback;
  }
  function getHistoryState() {
    return { history, index };
  }
  function setHistoryState(state) {
    history = state?.history ?? [];
    index = state?.index ?? -1;
    historyChangeCallback?.();
  }
  function cloneViewModel(vm) {
    return structuredClone(vm);
  }
  function pushHistory() {
    const vm = getViewModel();
    if (!vm) {
      return;
    }
    history = history.slice(0, index + 1);
    history.push(cloneViewModel(vm));
    if (history.length > HISTORY_LIMIT) {
      history.shift();
    }
    index = history.length - 1;
    historyChangeCallback?.();
    persistStateCallback3?.();
  }
  function undoVM() {
    if (!canUndo()) {
      return false;
    }
    index -= 1;
    applyHistoryEntry();
    return true;
  }
  function redoVM() {
    if (!canRedo()) {
      return false;
    }
    index += 1;
    applyHistoryEntry();
    return true;
  }
  function applyHistoryEntry() {
    const entry = history[index];
    if (!entry) {
      return;
    }
    setViewModel(cloneViewModel(entry));
    historyChangeCallback?.();
    persistStateCallback3?.();
  }
  function canUndo() {
    return index > 0;
  }
  function canRedo() {
    return index >= 0 && index < history.length - 1;
  }
  function clearHistory() {
    history = [];
    index = -1;
    historyChangeCallback?.();
    persistStateCallback3?.();
  }

  // src/WebviewController/snapshot/snapshot.ts
  function persistState() {
    const snapshot = {
      viewModel: getViewModel(),
      transform: getTransform(),
      options: getExtensionOptions(),
      history: getHistoryState()
    };
    vscode.setState(snapshot);
  }
  function restoreState() {
    const snapshot = vscode.getState();
    if (!snapshot || !snapshot.viewModel) {
      return false;
    }
    setViewModel(snapshot.viewModel);
    setTransform(snapshot.transform);
    updateExtensionOptions(snapshot.options);
    setHistoryState(snapshot.history);
    return true;
  }

  // src/WebviewController/renderViewport/renderInfoTree.ts
  function clearInfoTree() {
    while (infoTree.firstChild) {
      infoTree.removeChild(infoTree.firstChild);
    }
  }
  function applyExpandedState(expanded2) {
    if (expanded2) {
      infoTree.classList.remove("hidden");
      infoToggle.textContent = "-";
      infoToggle.setAttribute("aria-expanded", "true");
    } else {
      infoTree.classList.add("hidden");
      infoToggle.textContent = "+";
      infoToggle.setAttribute("aria-expanded", "false");
    }
  }
  function renderInfoTree(vm) {
    const previousFileChecks = collectChecks(".info-tree-checkbox-file", "filePath");
    const previousNodeChecks = collectChecks(".info-tree-checkbox-node", "nodeId");
    clearInfoTree();
    const nodesById = /* @__PURE__ */ new Map();
    for (const node of vm.nodes) {
      nodesById.set(node.id, node);
    }
    const sortedFiles = sortFiles(vm.files, vm.rootNodeId);
    for (const file of sortedFiles) {
      const fileEl = document.createElement("div");
      fileEl.className = "info-tree-file";
      fileEl.dataset.filePath = file.filePath;
      const fileRow = document.createElement("div");
      fileRow.className = "info-tree-row";
      if (file.nodeIds.includes(vm.rootNodeId)) {
        fileRow.appendChild(createCheckboxSpacer());
      } else {
        const fileCheckbox = document.createElement("input");
        fileCheckbox.type = "checkbox";
        fileCheckbox.className = "info-tree-checkbox info-tree-checkbox-file";
        fileCheckbox.dataset.filePath = file.filePath;
        fileCheckbox.checked = previousFileChecks.get(file.filePath) ?? false;
        fileRow.appendChild(fileCheckbox);
      }
      const fileLabel = document.createElement("span");
      fileLabel.className = "info-tree-label";
      fileLabel.textContent = file.displayName;
      fileRow.appendChild(fileLabel);
      fileEl.appendChild(fileRow);
      const nodeListEl = document.createElement("div");
      nodeListEl.className = "info-tree-node-list";
      const nodes = file.nodeIds.map((id) => nodesById.get(id)).filter((n) => n !== void 0);
      const sortedNodes = sortNodes(nodes, vm.rootNodeId);
      for (const node of sortedNodes) {
        const nodeRow = document.createElement("div");
        nodeRow.className = "info-tree-row";
        if (node.id === vm.rootNodeId) {
          nodeRow.appendChild(createCheckboxSpacer());
        } else {
          const nodeCheckbox = document.createElement("input");
          nodeCheckbox.type = "checkbox";
          nodeCheckbox.className = "info-tree-checkbox info-tree-checkbox-node";
          nodeCheckbox.dataset.nodeId = node.id;
          nodeCheckbox.checked = previousNodeChecks.get(node.id) ?? false;
          nodeRow.appendChild(nodeCheckbox);
        }
        const nodeLabel = document.createElement("span");
        nodeLabel.className = buildNodeLabelClassName(node);
        nodeLabel.dataset.nodeId = node.id;
        nodeLabel.textContent = node.name;
        nodeRow.appendChild(nodeLabel);
        nodeListEl.appendChild(nodeRow);
      }
      fileEl.appendChild(nodeListEl);
      infoTree.appendChild(fileEl);
    }
    applyVisibleChecks(vm);
  }
  function scrollToSearchSelectNode() {
    const label = infoTree.querySelector(".info-tree-label-node.search-select");
    label?.scrollIntoView({ block: "nearest" });
  }
  function buildNodeLabelClassName(node) {
    const classNames = ["info-tree-label", "info-tree-label-node"];
    if (node.view.searchSelect) {
      classNames.push("search-select");
    }
    if (node.view.searchHit) {
      classNames.push("search-hit");
    }
    return classNames.join(" ");
  }
  function createCheckboxSpacer() {
    const spacer = document.createElement("span");
    spacer.className = "info-tree-checkbox-spacer";
    return spacer;
  }
  function applyVisibleChecks(vm) {
    const visibleNodes = vm.nodes.filter(
      (node) => node.view.visibility === "visible"
    );
    const visibleNodeIds = new Set(visibleNodes.map((node) => node.id));
    const visibleFilePaths = new Set(
      vm.files.filter((file) => file.nodeIds.some((nodeId) => visibleNodeIds.has(nodeId))).map((file) => file.filePath)
    );
    const nodeCheckboxes = infoTree.querySelectorAll(
      ".info-tree-checkbox-node"
    );
    nodeCheckboxes.forEach((el) => {
      const id = el.dataset.nodeId;
      if (id !== void 0) {
        el.checked = visibleNodeIds.has(id);
      }
    });
    const fileCheckboxes = infoTree.querySelectorAll(
      ".info-tree-checkbox-file"
    );
    fileCheckboxes.forEach((el) => {
      const path = el.dataset.filePath;
      if (path !== void 0) {
        el.checked = visibleFilePaths.has(path);
      }
    });
  }
  function sortFiles(files, rootNodeId) {
    const rootFiles = [];
    const others = [];
    for (const file of files) {
      if (file.nodeIds.includes(rootNodeId)) {
        rootFiles.push(file);
      } else {
        others.push(file);
      }
    }
    const byName = (a, b) => a.displayName.localeCompare(b.displayName) || a.filePath.localeCompare(b.filePath);
    rootFiles.sort(byName);
    others.sort(byName);
    return [...rootFiles, ...others];
  }
  function sortNodes(nodes, rootNodeId) {
    const rootNodes = [];
    const others = [];
    for (const node of nodes) {
      if (node.id === rootNodeId) {
        rootNodes.push(node);
      } else {
        others.push(node);
      }
    }
    others.sort(
      (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
    );
    return [...rootNodes, ...others];
  }
  function collectChecks(selector, datasetKey) {
    const result = /* @__PURE__ */ new Map();
    const elements = infoTree.querySelectorAll(selector);
    elements.forEach((el) => {
      const key = el.dataset[datasetKey];
      if (key !== void 0) {
        result.set(key, el.checked);
      }
    });
    return result;
  }

  // src/WebviewController/renderViewport/renderGraph.ts
  var PADDING = 20;
  var NODE_HEIGHT = 28;
  var FILE_REMOVE_BUTTON_SIZE = 16;
  var FILE_REMOVE_BUTTON_MARGIN = 8;
  var FILE_HEADER_EXTRA_GAP = 4;
  var NODE_REMOVE_BUTTON_SIZE = 12;
  var NODE_REMOVE_BUTTON_MARGIN_VERTICAL = (NODE_HEIGHT - NODE_REMOVE_BUTTON_SIZE) / 2;
  var NODE_REMOVE_BUTTON_MARGIN_LEFT = 8;
  var NODE_REMOVE_BUTTON_MARGIN_RIGHT = 0;
  var NODE_REMOVE_BUTTON_AREA = NODE_REMOVE_BUTTON_MARGIN_LEFT + NODE_REMOVE_BUTTON_SIZE + NODE_REMOVE_BUTTON_MARGIN_RIGHT;
  var NODE_LABEL_MARGIN_LEFT = 12;
  var NODE_LABEL_MARGIN_RIGHT = 12;
  function estimateWidth(text) {
    return Math.max(
      80,
      text.length * 7 + NODE_LABEL_MARGIN_LEFT + NODE_LABEL_MARGIN_RIGHT
    );
  }
  function buildNodeClassName(node) {
    const classNames = ["func-node"];
    if (node.isRoot) {
      classNames.push("root");
    }
    if (node.view.searchSelect) {
      classNames.push("search-select");
    }
    if (node.view.searchHit) {
      classNames.push("search-hit");
    }
    return classNames.join(" ");
  }
  function clearViewport() {
    while (viewport.firstChild) {
      viewport.removeChild(viewport.firstChild);
    }
    tooltip.classList.add("hidden");
  }
  function pointsToPath(points) {
    if (!points || points.length === 0) {
      return "";
    }
    if (points.length < 3) {
      let d2 = `M${points[0].x},${points[0].y}`;
      for (let i = 1; i < points.length; i++) {
        d2 += ` L${points[i].x},${points[i].y}`;
      }
      return d2;
    }
    const R = 5;
    let d = `M${points[0].x},${points[0].y}`;
    for (let i = 1; i < points.length - 1; i++) {
      const prev = points[i - 1];
      const curr = points[i];
      const next = points[i + 1];
      const dx1 = curr.x - prev.x;
      const dy1 = curr.y - prev.y;
      const len1 = Math.sqrt(dx1 * dx1 + dy1 * dy1);
      const dx2 = next.x - curr.x;
      const dy2 = next.y - curr.y;
      const len2 = Math.sqrt(dx2 * dx2 + dy2 * dy2);
      const r = Math.min(R, len1 / 2, len2 / 2);
      const bx = curr.x - dx1 / len1 * r;
      const by = curr.y - dy1 / len1 * r;
      const ax = curr.x + dx2 / len2 * r;
      const ay = curr.y + dy2 / len2 * r;
      d += ` L${bx},${by} Q${curr.x},${curr.y} ${ax},${ay}`;
    }
    const last = points[points.length - 1];
    d += ` L${last.x},${last.y}`;
    return d;
  }
  function renderGraph(viewModel, resetViewport) {
    const visibleNodes = viewModel.nodes.filter(
      (node) => node.view.visibility === "visible"
    );
    const visibleNodeIds = new Set(visibleNodes.map((node) => node.id));
    const visibleEdges = viewModel.edges.filter(
      (edge) => edge.view.visibility === "visible" && visibleNodeIds.has(edge.from) && visibleNodeIds.has(edge.to)
    );
    const visibleFiles = viewModel.files.filter(
      (file) => file.nodeIds.some((nodeId) => visibleNodeIds.has(nodeId))
    );
    infoSummaryText.textContent = `Direction: ${viewModel.direction}  |  Visible Nodes: ${visibleNodes.length}/${viewModel.nodes.length}  |  Visible Files: ${visibleFiles.length}/${viewModel.files.length}`;
    renderInfoTree(viewModel);
    clearViewport();
    if (visibleNodes.length === 0) {
      setLayoutPositions(/* @__PURE__ */ new Map());
      if (resetViewport) {
        resetView();
      }
      return;
    }
    const graph = new dagre.graphlib.Graph({ compound: true });
    const graphOrientation = getGraphOrientation();
    graph.setGraph({
      rankdir: graphOrientation,
      nodesep: 30,
      ranksep: 60,
      marginx: PADDING,
      marginy: PADDING
    });
    graph.setDefaultEdgeLabel(() => ({}));
    for (const file of visibleFiles) {
      graph.setNode(file.filePath, {
        label: file.displayName,
        clusterLabelPos: "top"
      });
    }
    for (const node of visibleNodes) {
      graph.setNode(node.id, {
        label: node.name,
        width: estimateWidth(node.name) + (node.isRoot ? 0 : NODE_REMOVE_BUTTON_AREA),
        height: NODE_HEIGHT
      });
      graph.setParent(node.id, node.filePath);
    }
    for (const edge of visibleEdges) {
      graph.setEdge(edge.from, edge.to);
    }
    dagre.layout(graph);
    const positions = /* @__PURE__ */ new Map();
    for (const node of visibleNodes) {
      const layoutNode = graph.node(node.id);
      if (!layoutNode) {
        continue;
      }
      positions.set(node.id, { x: layoutNode.x, y: layoutNode.y });
    }
    setLayoutPositions(positions);
    for (const file of visibleFiles) {
      const layoutNode = graph.node(file.filePath);
      if (!layoutNode) {
        continue;
      }
      const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
      group.setAttribute("class", "file-group");
      group.dataset.filePath = file.filePath;
      const x = layoutNode.x - layoutNode.width / 2;
      const y = layoutNode.y - layoutNode.height / 2;
      const fileRectY = y - FILE_HEADER_EXTRA_GAP;
      const fileRectHeight = layoutNode.height + FILE_HEADER_EXTRA_GAP;
      const hasRemoveButton = !file.nodeIds.includes(viewModel.rootNodeId);
      const headerCenterY = fileRectY + FILE_REMOVE_BUTTON_MARGIN + FILE_REMOVE_BUTTON_SIZE / 2;
      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("x", String(x));
      rect.setAttribute("y", String(fileRectY));
      rect.setAttribute("width", String(layoutNode.width));
      rect.setAttribute("height", String(fileRectHeight));
      group.appendChild(rect);
      if (hasRemoveButton) {
        const buttonGroup = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "g"
        );
        buttonGroup.setAttribute("class", "file-remove-button");
        const buttonGroupEl = buttonGroup;
        buttonGroupEl.dataset.filePath = file.filePath;
        const buttonX = x + FILE_REMOVE_BUTTON_MARGIN;
        const buttonY = fileRectY + FILE_REMOVE_BUTTON_MARGIN;
        const buttonRect = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "rect"
        );
        buttonRect.setAttribute("x", String(buttonX));
        buttonRect.setAttribute("y", String(buttonY));
        buttonRect.setAttribute("width", String(FILE_REMOVE_BUTTON_SIZE));
        buttonRect.setAttribute("height", String(FILE_REMOVE_BUTTON_SIZE));
        buttonGroup.appendChild(buttonRect);
        const buttonText = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "text"
        );
        buttonText.setAttribute(
          "x",
          String(buttonX + FILE_REMOVE_BUTTON_SIZE / 2)
        );
        buttonText.setAttribute(
          "y",
          String(headerCenterY)
        );
        buttonText.setAttribute("text-anchor", "middle");
        buttonText.setAttribute("dominant-baseline", "middle");
        buttonText.textContent = "\xD7";
        buttonGroup.appendChild(buttonText);
        group.appendChild(buttonGroup);
      }
      const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
      text.setAttribute(
        "x",
        String(
          x + (hasRemoveButton ? FILE_REMOVE_BUTTON_MARGIN * 2 + FILE_REMOVE_BUTTON_SIZE : 10)
        )
      );
      text.setAttribute("y", String(headerCenterY));
      text.setAttribute("dominant-baseline", "middle");
      text.textContent = file.displayName;
      group.appendChild(text);
      viewport.appendChild(group);
    }
    for (const node of visibleNodes) {
      const layoutNode = graph.node(node.id);
      if (!layoutNode) {
        continue;
      }
      const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
      group.setAttribute("class", buildNodeClassName(node));
      const groupEl = group;
      groupEl.dataset.nodeId = node.id;
      groupEl.dataset.filePath = node.filePath;
      const x = layoutNode.x - layoutNode.width / 2;
      const y = layoutNode.y - layoutNode.height / 2;
      const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      rect.setAttribute("x", String(x));
      rect.setAttribute("y", String(y));
      rect.setAttribute("width", String(layoutNode.width));
      rect.setAttribute("height", String(layoutNode.height));
      group.appendChild(rect);
      const textAreaLeft = node.isRoot ? x : x + NODE_REMOVE_BUTTON_AREA;
      const textAreaRight = x + layoutNode.width;
      const textX = (textAreaLeft + NODE_LABEL_MARGIN_LEFT + textAreaRight - NODE_LABEL_MARGIN_RIGHT) / 2;
      const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
      text.setAttribute("x", String(textX));
      text.setAttribute("y", String(layoutNode.y + 4));
      text.setAttribute("text-anchor", "middle");
      text.textContent = node.name;
      group.appendChild(text);
      group.addEventListener("mouseenter", () => {
        tooltip.textContent = `${node.name}  (${node.kind})
${node.filePath}:${node.line + 1}
Click: open source`;
        tooltip.style.whiteSpace = "pre";
        tooltip.classList.remove("hidden");
      });
      group.addEventListener("mousemove", (event) => {
        tooltip.style.left = event.clientX + 12 + "px";
        tooltip.style.top = event.clientY + 12 + "px";
      });
      group.addEventListener("mouseleave", () => {
        tooltip.classList.add("hidden");
      });
      if (!node.isRoot) {
        const buttonGroup = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "g"
        );
        buttonGroup.setAttribute("class", "node-remove-button");
        const buttonGroupEl = buttonGroup;
        buttonGroupEl.dataset.nodeId = node.id;
        const buttonX = x + NODE_REMOVE_BUTTON_MARGIN_LEFT;
        const buttonY = y + NODE_REMOVE_BUTTON_MARGIN_VERTICAL;
        const buttonRect = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "rect"
        );
        buttonRect.setAttribute("x", String(buttonX));
        buttonRect.setAttribute("y", String(buttonY));
        buttonRect.setAttribute("width", String(NODE_REMOVE_BUTTON_SIZE));
        buttonRect.setAttribute("height", String(NODE_REMOVE_BUTTON_SIZE));
        buttonGroup.appendChild(buttonRect);
        const buttonText = document.createElementNS(
          "http://www.w3.org/2000/svg",
          "text"
        );
        buttonText.setAttribute(
          "x",
          String(buttonX + NODE_REMOVE_BUTTON_SIZE / 2)
        );
        buttonText.setAttribute(
          "y",
          String(buttonY + NODE_REMOVE_BUTTON_SIZE / 2)
        );
        buttonText.setAttribute("text-anchor", "middle");
        buttonText.setAttribute("dominant-baseline", "middle");
        buttonText.textContent = "\xD7";
        buttonGroup.appendChild(buttonText);
        group.appendChild(buttonGroup);
      }
      viewport.appendChild(group);
    }
    graph.edges().forEach((edgeRef) => {
      const layoutEdge = graph.edge(edgeRef);
      if (!layoutEdge || !layoutEdge.points) {
        return;
      }
      const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
      group.setAttribute("class", "edge");
      const groupEl = group;
      groupEl.dataset.edgeId = `${edgeRef.v}->${edgeRef.w}`;
      groupEl.dataset.from = edgeRef.v;
      groupEl.dataset.to = edgeRef.w;
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", pointsToPath(layoutEdge.points));
      path.setAttribute("marker-end", "url(#arrow)");
      group.appendChild(path);
      viewport.appendChild(group);
    });
    if (resetViewport) {
      resetView();
    }
  }

  // src/WebviewController/renderViewport/render.ts
  var persistStateCallback4;
  function setRenderPersistStateCallback(callback) {
    persistStateCallback4 = callback;
  }
  function renderViewport(resetViewport) {
    const vm = getViewModel();
    if (!vm) {
      infoSummaryText.textContent = "No graph loaded.";
      clearInfoTree();
      clearViewport();
      setLayoutPositions(/* @__PURE__ */ new Map());
      return;
    }
    renderGraph(vm, resetViewport);
    persistStateCallback4?.();
  }

  // src/WebviewController/interaction/buttonInteraction/export/exportPlantUml.ts
  function exportPlantUmlToClipboard() {
    const vm = getViewModel();
    if (!vm) {
      return;
    }
    const text = buildPlantUmlText(vm);
    vscode.postMessage({ type: "exportPlantUml", text });
  }
  function buildPlantUmlText(vm) {
    const visibleNodes = vm.nodes.filter((n) => n.view.visibility === "visible");
    const visibleNodeIds = new Set(visibleNodes.map((n) => n.id));
    const visibleEdges = vm.edges.filter(
      (e) => e.view.visibility === "visible" && visibleNodeIds.has(e.from) && visibleNodeIds.has(e.to)
    );
    const aliasByNodeId = /* @__PURE__ */ new Map();
    visibleNodes.forEach((node, index2) => {
      aliasByNodeId.set(node.id, `${node.name}_r${index2 + 1}`);
    });
    const nodesByFile = /* @__PURE__ */ new Map();
    for (const node of visibleNodes) {
      const arr = nodesByFile.get(node.filePath) ?? [];
      arr.push(node);
      nodesByFile.set(node.filePath, arr);
    }
    const lines = ["@startuml"];
    const graphOrientation = getGraphOrientation();
    if (graphOrientation == "TB") {
    } else if (graphOrientation == "LR") {
      lines.push("left to right direction");
    }
    let packageIndex = 1;
    for (const file of vm.files) {
      const nodes = nodesByFile.get(file.filePath);
      if (!nodes || nodes.length === 0) {
        continue;
      }
      lines.push(
        `package "${escapeLabel(file.displayName)}" as ${escapeLabel(
          file.displayName
        )}_p${packageIndex++} {`
      );
      for (const node of nodes) {
        lines.push(`  ${renderNode(node, aliasByNodeId)}`);
      }
      lines.push("}");
      nodesByFile.delete(file.filePath);
    }
    for (const nodes of nodesByFile.values()) {
      for (const node of nodes) {
        lines.push(renderNode(node, aliasByNodeId));
      }
    }
    for (const edge of visibleEdges) {
      const from = aliasByNodeId.get(edge.from);
      const to = aliasByNodeId.get(edge.to);
      if (!from || !to) {
        continue;
      }
      lines.push(`${escapeLabel(from)} --> ${escapeLabel(to)}`);
    }
    lines.push("@enduml");
    return lines.join("\n");
  }
  function renderNode(node, aliasByNodeId) {
    const alias = aliasByNodeId.get(node.id);
    const color = node.isRoot ? " #LightBlue" : "";
    return `rectangle "${escapeLabel(node.name)}" as ${escapeLabel(alias)}${color}`;
  }
  function escapeLabel(text) {
    return text.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  }

  // src/WebviewController/interaction/buttonInteraction/button.ts
  function showAllNodes() {
    const vm = getViewModel();
    if (!vm) {
      return;
    }
    setAllVisibility("visible");
    pushHistory();
    renderViewport(false);
  }
  function hideAllNodes() {
    const vm = getViewModel();
    if (!vm) {
      return;
    }
    setAllHiddenExceptRoot();
    pushHistory();
    renderViewport(false);
  }
  function exportPlantUml() {
    const vm = getViewModel();
    if (!vm) {
      return;
    }
    exportPlantUmlToClipboard();
  }
  function setAllVisibility(visibility) {
    const vm = getViewModel();
    if (!vm) {
      return;
    }
    for (const node of vm.nodes) {
      node.view.visibility = visibility;
    }
    for (const edge of vm.edges) {
      edge.view.visibility = visibility;
    }
  }
  function setAllHiddenExceptRoot() {
    const vm = getViewModel();
    if (!vm) {
      return;
    }
    for (const node of vm.nodes) {
      node.view.visibility = node.id === vm.rootNodeId ? "visible" : "hidden";
    }
    for (const edge of vm.edges) {
      edge.view.visibility = "hidden";
    }
  }

  // src/WebviewController/interaction/buttonInteraction/historyButton.ts
  function handleUndoClick() {
    if (undoVM()) {
      renderViewport(false);
    }
  }
  function handleRedoClick() {
    if (redoVM()) {
      renderViewport(false);
    }
  }
  function updateHistoryButtonState() {
    btnUndo.disabled = !canUndo();
    btnRedo.disabled = !canRedo();
  }

  // src/WebviewController/interaction/buttonInteraction/export/exportUtil.ts
  var EXPORT_PADDING = 20;
  function fitToGraphBounds(cloned) {
    const bbox = viewport.getBBox();
    const x = bbox.x - EXPORT_PADDING;
    const y = bbox.y - EXPORT_PADDING;
    const w = bbox.width + EXPORT_PADDING * 2;
    const h = bbox.height + EXPORT_PADDING * 2;
    const clonedViewport = cloned.querySelector("#viewport");
    if (clonedViewport) {
      clonedViewport.removeAttribute("transform");
    }
    cloned.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
    cloned.setAttribute("width", String(w));
    cloned.setAttribute("height", String(h));
  }
  function inlineStyles(cloned) {
    const clonedEls = cloned.querySelectorAll("*");
    const originalEls = svg.querySelectorAll("*");
    const RECT_PROPS = ["fill", "stroke", "strokeWidth"];
    const TEXT_PROPS = ["fill", "fontSize", "fontFamily", "fontWeight"];
    const PATH_PROPS = ["fill", "stroke", "strokeWidth"];
    for (let i = 0; i < clonedEls.length; i++) {
      const clonedEl = clonedEls[i];
      const originalEl = originalEls[i];
      if (!originalEl) {
        continue;
      }
      const tag = clonedEl.tagName.toLowerCase();
      let props;
      if (tag === "rect") {
        props = RECT_PROPS;
      } else if (tag === "text") {
        props = TEXT_PROPS;
      } else if (tag === "path") {
        props = PATH_PROPS;
      } else {
        continue;
      }
      const computed = getComputedStyle(originalEl);
      for (const prop of props) {
        const value = computed[prop];
        if (value) {
          clonedEl.style[prop] = value;
        }
      }
    }
    const markerPath = cloned.querySelector("marker path");
    const originalMarkerPath = svg.querySelector("marker path");
    if (markerPath && originalMarkerPath) {
      const computed = getComputedStyle(originalMarkerPath);
      markerPath.style.fill = computed.fill;
    }
  }

  // src/WebviewController/interaction/buttonInteraction/export/exportSvg.ts
  function exportSvgToFile() {
    const cloned = svg.cloneNode(true);
    inlineStyles(cloned);
    fitToGraphBounds(cloned);
    const serializer = new XMLSerializer();
    const svgText = serializer.serializeToString(cloned);
    vscode.postMessage({ type: "exportSvg", svgText });
  }

  // src/WebviewController/interaction/buttonInteraction/export/exportPng.ts
  function exportPngToFile() {
    const cloned = svg.cloneNode(true);
    inlineStyles(cloned);
    fitToGraphBounds(cloned);
    const serializer = new XMLSerializer();
    const svgText = serializer.serializeToString(cloned);
    const svgDataUrl = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgText);
    const img = new Image();
    img.onload = () => {
      const PNG_SCALE = getPngExportScale();
      const canvas = document.createElement("canvas");
      canvas.width = Number(cloned.getAttribute("width")) * PNG_SCALE;
      canvas.height = Number(cloned.getAttribute("height")) * PNG_SCALE;
      const ctx = canvas.getContext("2d");
      ctx.scale(PNG_SCALE, PNG_SCALE);
      ctx.drawImage(img, 0, 0);
      const pngDataUrl = canvas.toDataURL("image/png");
      vscode.postMessage({ type: "exportPng", pngDataUrl });
    };
    img.onerror = (e) => {
      console.error("PNG export failed: image load error", e);
    };
    img.src = svgDataUrl;
  }

  // src/WebviewController/interaction/buttonInteraction/export/exportMenu.ts
  function toggleExportMenu(event) {
    event.stopPropagation();
    exportMenu.classList.toggle("hidden");
  }
  function hideExportMenu() {
    exportMenu.classList.add("hidden");
  }
  function handleWindowClickForExportMenu(event) {
    const target = event.target;
    if (btnExport.contains(target) || exportMenu.contains(target)) {
      return;
    }
    hideExportMenu();
  }
  function handleWindowKeyDownForExportMenu(event) {
    if (event.key === "Escape") {
      hideExportMenu();
    }
  }

  // src/WebviewController/interaction/graphInteraction/graphInteractionUtil.ts
  function resolveNodeFromEventTarget(target) {
    const element = target;
    if (element?.closest(".node-remove-button")) {
      return null;
    }
    const group = element?.closest(".func-node");
    if (!group) {
      return null;
    }
    const nodeId = group.dataset.nodeId;
    if (!nodeId) {
      return null;
    }
    const vm = getViewModel();
    if (!vm) {
      return null;
    }
    const node = vm.nodes.find((item) => item.id === nodeId);
    if (!node) {
      return null;
    }
    return { vm, node };
  }

  // src/WebviewController/interaction/graphInteraction/nodeContextMenu.ts
  var contextMenuNode = null;
  function handleViewportContextMenu(event) {
    const resolved = resolveNodeFromEventTarget(event.target);
    if (!resolved) {
      return;
    }
    showNodeContextMenu(resolved.node, event);
  }
  function showNodeContextMenu(node, event) {
    event.preventDefault();
    event.stopPropagation();
    contextMenuNode = node;
    tooltip.classList.add("hidden");
    contextMenu.style.left = `${event.clientX}px`;
    contextMenu.style.top = `${event.clientY}px`;
    contextMenu.classList.remove("hidden");
    const menuRect = contextMenu.getBoundingClientRect();
    const maxLeft = window.innerWidth - menuRect.width - 8;
    const maxTop = window.innerHeight - menuRect.height - 8;
    contextMenu.style.left = `${Math.max(8, Math.min(event.clientX, maxLeft))}px`;
    contextMenu.style.top = `${Math.max(8, Math.min(event.clientY, maxTop))}px`;
  }
  function hideNodeContextMenu() {
    const activeElement = document.activeElement;
    if (activeElement && contextMenu.contains(activeElement)) {
      activeElement.blur();
    }
    contextMenuNode = null;
    contextMenu.classList.add("hidden");
  }
  function handleContextMenuOutgoingClick(event) {
    handleContextMenuRequest(event, "outgoing");
    hideNodeContextMenu();
  }
  function handleContextMenuIncomingClick(event) {
    handleContextMenuRequest(event, "incoming");
    hideNodeContextMenu();
  }
  function handleContextMenuShowPathToRootClick() {
    if (!contextMenuNode) {
      return;
    }
    applyPathVisualization(contextMenuNode.id);
    pushHistory();
    renderViewport(true);
    hideNodeContextMenu();
  }
  function handleWindowClickForContextMenu(event) {
    const target = event.target;
    if (target?.closest("#node-context-menu")) {
      return;
    }
    hideNodeContextMenu();
  }
  function handleWindowKeyDownForContextMenu(event) {
    if (event.key === "Escape") {
      hideNodeContextMenu();
    }
  }
  function applyPathVisualization(clickedNodeId) {
    const vm = getViewModel();
    if (!vm) {
      return;
    }
    const { sourceId, targetId } = getPathEndpoints(vm, clickedNodeId);
    if (sourceId === targetId) {
      for (const node of vm.nodes) {
        node.view.visibility = node.id === sourceId ? "visible" : "hidden";
      }
      for (const edge of vm.edges) {
        edge.view.visibility = "hidden";
      }
      return;
    }
    const reachableFromSource = collectReachableNodes(
      sourceId,
      vm.edges,
      "forward"
    );
    const canReachTarget = collectReachableNodes(
      targetId,
      vm.edges,
      "reverse"
    );
    const pathNodeIds = /* @__PURE__ */ new Set();
    const pathEdgeIds = /* @__PURE__ */ new Set();
    for (const node of vm.nodes) {
      if (reachableFromSource.has(node.id) && canReachTarget.has(node.id)) {
        pathNodeIds.add(node.id);
      }
    }
    for (const edge of vm.edges) {
      if (reachableFromSource.has(edge.from) && canReachTarget.has(edge.to)) {
        pathEdgeIds.add(edge.id);
      }
    }
    if (pathNodeIds.size === 0) {
      pathNodeIds.add(vm.rootNodeId);
      pathNodeIds.add(clickedNodeId);
    }
    for (const node of vm.nodes) {
      node.view.visibility = pathNodeIds.has(node.id) ? "visible" : "hidden";
    }
    for (const edge of vm.edges) {
      edge.view.visibility = pathEdgeIds.has(edge.id) ? "visible" : "hidden";
    }
  }
  function handleContextMenuRequest(event, direction) {
    event.preventDefault();
    event.stopPropagation();
    if (!contextMenuNode) {
      hideNodeContextMenu();
      return;
    }
    vscode.postMessage({
      type: "requestGraphFromNode",
      direction,
      filePath: contextMenuNode.filePath,
      line: contextMenuNode.line,
      character: contextMenuNode.character
    });
    hideNodeContextMenu();
  }
  function getPathEndpoints(vm, clickedNodeId) {
    if (vm.direction === "incoming") {
      return { sourceId: clickedNodeId, targetId: vm.rootNodeId };
    }
    return { sourceId: vm.rootNodeId, targetId: clickedNodeId };
  }

  // src/WebviewController/interaction/graphInteraction/nodeClick.ts
  function handleViewportClick(event) {
    const resolved = resolveNodeFromEventTarget(event.target);
    if (!resolved) {
      return;
    }
    handleNodeClick(resolved.vm, resolved.node, event);
  }
  function handleNodeClick(vm, node, event) {
    event.stopPropagation();
    if (event.shiftKey) {
    } else {
      vscode.postMessage({
        type: "nodeClick",
        filePath: node.filePath,
        line: node.line,
        character: node.character
      });
    }
  }
  function handleFolderClick(event) {
    const target = event.target;
    const button = target?.closest(".file-remove-button");
    if (!button) {
      return;
    }
    const filePath = button.dataset.filePath ?? button.closest(".file-group")?.getAttribute("data-file-path");
    if (!filePath) {
      return;
    }
    event.stopPropagation();
    hideNodeContextMenu();
    const vm = getViewModel();
    if (!vm) {
      return;
    }
    hideFile(vm, filePath);
    hideUnreachableNodes(vm);
    pushHistory();
    renderViewport(false);
  }
  function handleNodeRemoveClick(event) {
    const target = event.target;
    const button = target?.closest(".node-remove-button");
    if (!button) {
      return;
    }
    const nodeId = button.dataset.nodeId;
    if (!nodeId) {
      return;
    }
    event.stopPropagation();
    hideNodeContextMenu();
    nodeRemoveFromVM(nodeId);
  }
  function nodeRemoveFromVM(nodeId) {
    const vm = getViewModel();
    if (!vm) {
      return;
    }
    if (nodeId === vm.rootNodeId) {
      return;
    }
    hideNodes(vm, /* @__PURE__ */ new Set([nodeId]));
    hideUnreachableNodes(vm);
    pushHistory();
    renderViewport(false);
  }

  // src/WebviewController/interaction/graphInteraction/viewportInteraction.ts
  function handleWindowKeyDownForRedoUndo(event) {
    if (isTextInputTarget(event)) {
      return;
    }
    if (event.ctrlKey && event.key === "z") {
      suppressBrowserUndoRedo(event);
      handleUndoClick();
    } else if (event.ctrlKey && event.key === "y" || event.ctrlKey && event.shiftKey && event.key === "Z") {
      suppressBrowserUndoRedo(event);
      handleRedoClick();
    }
  }
  function isTextInputTarget(event) {
    const target = event.target;
    if (!(target instanceof Element)) {
      return false;
    }
    return target.closest("input, textarea") !== null;
  }
  function suppressBrowserUndoRedo(event) {
    event.preventDefault();
    event.stopPropagation();
  }

  // src/WebviewController/interaction/infoInteraction.ts
  var expanded = false;
  function handleInfoTreeToggle() {
    expanded = !expanded;
    applyExpandedState(expanded);
  }
  function handleInfoTreeFileClick(event) {
    const target = event.target;
    const checkbox = target?.closest(
      ".info-tree-checkbox-file"
    );
    if (!checkbox) {
      return;
    }
    const filePath = checkbox.dataset.filePath;
    if (!filePath) {
      return;
    }
    if (checkbox.checked) {
      const vm = getViewModel();
      if (!vm) {
        return;
      }
      unhideFile(vm, filePath);
      hideUnreachableNodes(vm);
      pushHistory();
      renderViewport(false);
    } else {
      const vm = getViewModel();
      if (!vm) {
        return;
      }
      hideFile(vm, filePath);
      hideUnreachableNodes(vm);
      pushHistory();
      renderViewport(false);
    }
  }
  function handleInfoTreeNodeNameClick(event) {
    const target = event.target;
    const label = target?.closest(".info-tree-label-node");
    if (!label) {
      return;
    }
    const nodeId = label.dataset.nodeId;
    if (!nodeId) {
      return;
    }
    const checkbox = label.closest(".info-tree-row")?.querySelector(".info-tree-checkbox-node");
    if (checkbox && !checkbox.checked) {
      return;
    }
    centerOnNode(nodeId);
  }
  function handleInfoTreeNodeClick(event) {
    const target = event.target;
    const checkbox = target?.closest(
      ".info-tree-checkbox-node"
    );
    if (!checkbox) {
      return;
    }
    const nodeId = checkbox.dataset.nodeId;
    if (!nodeId) {
      return;
    }
    if (checkbox.checked) {
      const vm = getViewModel();
      if (!vm) {
        return;
      }
      unhideNode(vm, nodeId);
      hideUnreachableNodes(vm);
      pushHistory();
      renderViewport(false);
    } else {
      nodeRemoveFromVM(nodeId);
    }
  }

  // src/WebviewController/serach/search.ts
  var SearchDirection = {
    Forward: 1,
    Backward: -1
  };
  var searchState = { query: "", hitIds: [], currentIndex: -1 };
  function getSearchState() {
    return searchState;
  }
  function setSearchState(state) {
    searchState = state;
  }
  function clearSearchState() {
    searchState = { query: "", hitIds: [], currentIndex: -1 };
  }
  function runSearch(query, initialIndex, vm) {
    const refreshed = refreshSearchResults(query, vm);
    if (refreshed.hitIds.length === 0) {
      return {
        hitIds: [],
        currentIndex: -1,
        totalHits: 0,
        currentNodeId: void 0,
        hitsChanged: refreshed.hitsChanged
      };
    }
    const targetIndex = initialIndex === "last" ? refreshed.hitIds.length - 1 : 0;
    setSearchState({
      query,
      hitIds: refreshed.hitIds,
      currentIndex: targetIndex
    });
    return {
      hitIds: refreshed.hitIds,
      currentIndex: targetIndex,
      totalHits: refreshed.hitIds.length,
      currentNodeId: refreshed.hitIds[targetIndex],
      hitsChanged: refreshed.hitsChanged
    };
  }
  function updateHitState(direction, vm) {
    const previous = getSearchState();
    const currentNodeId = previous.currentIndex >= 0 ? previous.hitIds[previous.currentIndex] : void 0;
    const refreshed = refreshSearchResults(previous.query, vm, currentNodeId);
    if (refreshed.hitIds.length === 0) {
      return {
        hitIds: [],
        currentIndex: -1,
        totalHits: 0,
        currentNodeId: void 0,
        hitsChanged: refreshed.hitsChanged
      };
    }
    const baseIndex = refreshed.currentIndex >= 0 ? refreshed.currentIndex : direction === SearchDirection.Forward ? -1 : refreshed.hitIds.length;
    const targetIndex = wrapIndex(
      baseIndex + direction,
      refreshed.hitIds.length
    );
    setSearchState({
      query: previous.query,
      hitIds: refreshed.hitIds,
      currentIndex: targetIndex
    });
    return {
      hitIds: refreshed.hitIds,
      currentIndex: targetIndex,
      totalHits: refreshed.hitIds.length,
      currentNodeId: refreshed.hitIds[targetIndex],
      hitsChanged: refreshed.hitsChanged
    };
  }
  function refreshSearchResults(query, vm, currentNodeId) {
    if (!vm) {
      clearSearchState();
      return { hitIds: [], currentIndex: -1, hitsChanged: false };
    }
    const hitIds = collectHitIds(vm, query);
    const previous = getSearchState();
    const hitsChanged = previous.query !== query || !areStringArraysEqual(previous.hitIds, hitIds);
    const currentIndex = currentNodeId !== void 0 ? hitIds.indexOf(currentNodeId) : -1;
    setSearchState({
      query,
      hitIds,
      currentIndex
    });
    return {
      hitIds,
      currentIndex,
      hitsChanged
    };
  }
  function collectHitIds(vm, query) {
    const normalizedQuery = query.toLowerCase();
    return vm.nodes.filter(
      (node) => node.view.visibility === "visible" && node.name.toLowerCase().includes(normalizedQuery)
    ).map((node) => node.id);
  }
  function areStringArraysEqual(a, b) {
    if (a.length !== b.length) {
      return false;
    }
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) {
        return false;
      }
    }
    return true;
  }
  function wrapIndex(index2, length) {
    return (index2 % length + length) % length;
  }

  // src/WebviewController/interaction/SearchInteraction.ts
  var EMPTY_SEARCH_RESULT = {
    hitIds: [],
    currentIndex: -1,
    totalHits: 0,
    currentNodeId: void 0,
    hitsChanged: false
  };
  function handleSearchPrevClick() {
    searchMain(SearchDirection.Backward);
  }
  function handleSearchNextClick() {
    searchMain(SearchDirection.Forward);
  }
  function handleSearchInputKeyDown(event) {
    if (event.key !== "Enter") {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const direction = event.shiftKey ? SearchDirection.Backward : SearchDirection.Forward;
    searchMain(direction);
  }
  function searchMain(direction) {
    const query = normalizeQuery(searchInput.value);
    if (!query) {
      clearSearchState();
      applySearchResultToView(EMPTY_SEARCH_RESULT);
    } else {
      const previous = getSearchState();
      const vm = getViewModel();
      if (!vm)
        return;
      const result = query !== previous.query || previous.hitIds.length === 0 ? runSearch(query, 0, vm) : updateHitState(direction, vm);
      applySearchResultToView(result);
    }
  }
  function applySearchResultToView(result) {
    const vm = getViewModel();
    if (!vm) {
      return;
    }
    const searchHitChanged = updateSearchHitNodes(vm, result.hitIds);
    const searchSelectChanged = updateSearchSelectNode(vm, result.currentNodeId);
    updateIndicator(result.currentIndex, result.totalHits);
    if (result.hitsChanged || searchHitChanged || searchSelectChanged) {
      renderViewport(false);
    }
    if (result.currentNodeId !== void 0) {
      centerOnNode(result.currentNodeId);
      scrollToSearchSelectNode();
    }
  }
  function updateIndicator(currentIndex, totalHits) {
    if (currentIndex < 0 || totalHits === 0) {
      searchIndicator.textContent = "0/0";
      return;
    }
    searchIndicator.textContent = `${currentIndex + 1}/${totalHits}`;
  }
  function normalizeQuery(value) {
    return value.trim();
  }

  // src/WebviewController/interaction/viewCtrlInteraction.ts
  var isPanning = false;
  var panStart = { x: 0, y: 0 };
  var panOriginal = { x: 0, y: 0 };
  function handleViewportMouseDown(event) {
    const target = event.target;
    if (target?.closest(".func-node, .file-remove-button, .node-remove-button")) {
      event.stopPropagation();
    }
  }
  function handleSvgMouseDown(event) {
    isPanning = true;
    panStart = { x: event.clientX, y: event.clientY };
    const t = getTransform();
    panOriginal = { x: t.x, y: t.y };
  }
  function handleWindowMouseMove(event) {
    if (!isPanning) {
      return;
    }
    const t = getTransform();
    setTransform({
      x: panOriginal.x + (event.clientX - panStart.x),
      y: panOriginal.y + (event.clientY - panStart.y),
      scale: t.scale
    });
  }
  function handleWindowMouseUp() {
    isPanning = false;
  }
  function handleSvgWheel(event) {
    event.preventDefault();
    if (event.deltaX !== 0) {
      panBy(event.deltaX, 0);
    }
    if (event.deltaY !== 0) {
      zoomAt(event, event.deltaY);
    }
  }
  function panBy(dx, dy) {
    const t = getTransform();
    setTransform({ x: t.x - dx, y: t.y - dy, scale: t.scale });
  }
  function zoomAt(event, deltaY) {
    const delta = deltaY > 0 ? 0.9 : 1.1;
    const rect = svg.getBoundingClientRect();
    const mx = event.clientX - rect.left;
    const my = event.clientY - rect.top;
    const t = getTransform();
    const newScale = Math.max(0.1, Math.min(5, t.scale * delta));
    const factor = newScale / t.scale;
    setTransform({
      x: mx - (mx - t.x) * factor,
      y: my - (my - t.y) * factor,
      scale: newScale
    });
  }

  // src/WebviewController/startup/startup.ts
  setViewModelPersistStateCallback(persistState);
  setTransformPersistStateCallback(persistState);
  setRenderPersistStateCallback(persistState);
  setHistoryChangeCallback(updateHistoryButtonState);
  setHistoryPersistStateCallback(persistState);
  if (restoreState()) {
    renderViewport(false);
  }
  window.addEventListener("message", (event) => {
    if (event.data && event.data.type === "updateGraph") {
      updateExtensionOptions(event.data.extensionOptions);
      setViewModel(createGraphViewModel(event.data.graphData));
      clearHistory();
      pushHistory();
      renderViewport(true);
    }
  });
  btnReset.addEventListener("click", resetView);
  btnShowAll.addEventListener("click", showAllNodes);
  btnHideAll.addEventListener("click", hideAllNodes);
  btnUndo.addEventListener("click", handleUndoClick);
  btnRedo.addEventListener("click", handleRedoClick);
  btnExport.addEventListener("click", toggleExportMenu);
  btnExportPlantUml.addEventListener("click", () => {
    exportPlantUml();
    hideExportMenu();
  });
  btnExportSvg.addEventListener("click", () => {
    exportSvgToFile();
    hideExportMenu();
  });
  btnExportPng.addEventListener("click", () => {
    exportPngToFile();
    hideExportMenu();
  });
  window.addEventListener("click", handleWindowClickForExportMenu);
  window.addEventListener("keydown", handleWindowKeyDownForExportMenu);
  searchInput.addEventListener("keydown", handleSearchInputKeyDown);
  btnSearchNext.addEventListener("click", handleSearchNextClick);
  btnSearchPrev.addEventListener("click", handleSearchPrevClick);
  viewport.addEventListener("click", handleViewportClick);
  viewport.addEventListener("contextmenu", handleViewportContextMenu);
  contextMenuOutgoing.addEventListener("click", handleContextMenuOutgoingClick);
  contextMenuIncoming.addEventListener("click", handleContextMenuIncomingClick);
  contextMenuShowPathToRoot.addEventListener("click", handleContextMenuShowPathToRootClick);
  window.addEventListener("click", handleWindowClickForContextMenu);
  window.addEventListener("keydown", handleWindowKeyDownForContextMenu);
  window.addEventListener("keydown", handleWindowKeyDownForRedoUndo, true);
  viewport.addEventListener("click", handleFolderClick);
  viewport.addEventListener("click", handleNodeRemoveClick);
  infoToggle.addEventListener("click", handleInfoTreeToggle);
  infoTree.addEventListener("click", handleInfoTreeFileClick);
  infoTree.addEventListener("click", handleInfoTreeNodeClick);
  infoTree.addEventListener("click", handleInfoTreeNodeNameClick);
  viewport.addEventListener("mousedown", handleViewportMouseDown);
  svg.addEventListener("mousedown", handleSvgMouseDown);
  window.addEventListener("mousemove", handleWindowMouseMove);
  window.addEventListener("mouseup", handleWindowMouseUp);
  svg.addEventListener("wheel", handleSvgWheel, { passive: false });
})();
