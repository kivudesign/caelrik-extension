import * as vscode from 'vscode';
import type { Bundle, ComponentInfo, MethodInfo } from './core/data';
import { classMarkdown, methodMarkdown } from './core/context';

type Node = { kind: 'component'; info: ComponentInfo } | { kind: 'method'; info: ComponentInfo; method: MethodInfo };

/** The Caelrik Components view: every component, and its methods. */
export class ComponentsView implements vscode.TreeDataProvider<Node> {
  constructor(private readonly bundle: Bundle) {}

  getChildren(node?: Node): Node[] {
    if (!node) {
      return this.bundle.data.components.map((info) => ({ kind: 'component', info }));
    }
    if (node.kind === 'component') {
      return node.info.methods.map((method) => ({ kind: 'method', info: node.info, method }));
    }
    return [];
  }

  getTreeItem(node: Node): vscode.TreeItem {
    if (node.kind === 'component') {
      const item = new vscode.TreeItem(node.info.class, vscode.TreeItemCollapsibleState.Collapsed);
      item.description = node.info.name;
      item.tooltip = new vscode.MarkdownString(classMarkdown(node.info));
      item.iconPath = new vscode.ThemeIcon('symbol-class');
      item.contextValue = 'caelrikComponent';
      return item;
    }
    const item = new vscode.TreeItem(node.method.name, vscode.TreeItemCollapsibleState.None);
    item.description = node.method.signature.slice(node.method.name.length);
    item.tooltip = new vscode.MarkdownString(methodMarkdown(node.info, node.method));
    item.iconPath = new vscode.ThemeIcon('symbol-method');
    return item;
  }
}
