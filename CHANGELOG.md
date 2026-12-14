# Change Log

All notable changes to this extension will be documented in this file.

## 0.5.1
- Fix horizontal scrolling zooming in on the graph.
    - Horizontal mouse wheel (tilt wheel) and sideways touchpad swipes now pan the graph left/right instead of always zooming in.
    - Vertical mouse wheel continues to zoom as before.
    - An option for alternative scroll/zoom controls (e.g. for touchpad users) is planned for a future release.
## 0.5.0
- Add Undo and Redo functionality for the graph.
    - Available when hiding or showing functions or files in the graph.
    - Undo: Available via:
        - Ctrl+z
        - Click the Undo button in the top-left corner of the screen
    - Redo: Available via:
        - Ctrl+y
        - Ctrl+Shift+z
        - Click the Redo button in the top-left corner of the screen
## 0.4.0
- Add a tab that displays graph files and functions in a tree view.
    - Display all files and functions, including hidden ones.
    - Allow files and functions to be shown or hidden.
    - Clicking the + button on the right side of the tab displaying “Direction: - | Visible Nodes: - | Visible Files: -” shows the tree.
## 0.3.0
- Add SVG and PNG export formats for graph export.
    - SVG: Exports the current graph as a SVG file.
    - PNG: Exports the current graph as a PNG file. The resolution can be configured in the extension settings.
## 0.2.0
- You can now choose the display orientation of the call graph: vertical (default) or horizontal.
- The default remains vertical as before.
- This can be configured via the "Graph Orientation" setting in the extension settings.
## 0.1.4
- Fix error messages for the "Show Incoming Call Graph" and "Show Outgoing Call Graph" commands
## 0.1.3
- Update readme
## 0.1.2
- Fix readme
- Fix changelog
## 0.1.1
- Reduce package size
## 0.1.0
- Initial release