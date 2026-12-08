/* eslint-disable @typescript-eslint/no-explicit-any */

declare module "vscode" {
  export class ExtensionContext {
    subscriptions: Disposable[];
    workspacePath: string;
    secrets: SecretStorage;
    storagePath: string;
    globalStoragePath: string;
    extensionUri: Uri;
    asAbsolutePath(relativePath: string): string;
  }

  export class SecretStorage {
    get(key: string): Thenable<string | undefined>;
    store(key: string, value: string): Thenable<void>;
    delete(key: string): Thenable<void>;
  }

  export namespace window {
    export function showInformationMessage(message: string, ...items: any[]): Thenable<any | undefined>;
    export function showErrorMessage(message: string, ...items: any[]): Thenable<any | undefined>;
    export function showWarningMessage(message: string, ...items: any[]): Thenable<any | undefined>;
    export function showInformationMessage(message: string, options: { modal: boolean }): Thenable<any | undefined>;
    export function showErrorMessage(message: string, options: { modal: boolean }): Thenable<any | undefined>;
    export function showWarningMessage(message: string, options: { modal: boolean }): Thenable<any | undefined>;
    export const activeTextEditor: TextEditor | undefined;
    export const commands: {
      registerCommand(command: string, callback: (...args: any[]) => any, thisArg?: any): Disposable;
      executeCommand<T = unknown>(command: string, ...rest: any[]): Thenable<T>;
    };
    export function createWebviewPanel(
      viewType: string,
      title: string,
      column: ViewColumn | { viewColumn: number },
      options?: WebviewPanelOptions
    ): WebviewPanel;
  }

  export namespace workspace {
    export function getConfiguration(section?: string): WorkspaceConfiguration;
  }

  export namespace commands {
    export function registerCommand(command: string, callback: (...args: any[]) => any, thisArg?: any): Disposable;
    export function executeCommand<T = unknown>(command: string, ...rest: any[]): Thenable<T>;
  }

  export class Disposable {
    constructor(dispose: () => any);
    dispose(): any;
    static from(...disposables: Disposable[]): Disposable;
  }

  export class WebviewPanel {
    id: string;
    title: string;
    viewColumn: ViewColumn;
    webview: Webview;
    onDidDispose(listener: () => any, thisArgs?: any, disposables?: Disposable[]): Disposable;
    dispose(): void;
    reveal(column: ViewColumn): void;
  }

  export class Webview {
    asWebviewUri(uri: Uri): Uri;
    html: string;
    onDidReceiveMessage(listener: (e: any) => any, thisArgs?: any, disposables?: Disposable[]): Disposable;
    postMessage(message: any): Thenable<boolean>;
  }

  export class Uri {
    static file(path: string): Uri;
    static parse(value: string): Uri;
    scheme: string;
    path: string;
    fsPath: string;
    toString(): string;
  }

  export class TextEditor {
    document: TextDocument;
    selection: Selection;
  }

  export class TextDocument {
    getText(range?: Range): string;
  }

  export class Range {
    constructor(start: Position, end: Position);
  }

  export class Position {
    constructor(line: number, character: number);
  }

  export class Selection {
    anchor: Position;
    active: Position;
  }

  export enum ViewColumn {
    One = 1,
    Two = 2,
    Three = 3,
    Four = 4,
    Five = 5,
    Six = 6,
    Seven = 7,
    Eight = 8,
    Nine = 9,
  }

  export interface WebviewPanelOptions {
    enableScripts?: boolean;
    retainContextWhenHidden?: boolean;
  }

  export interface WorkspaceConfiguration {
    get<T>(key: string, defaultValue?: T): T | undefined;
    update(key: string, value: any, configurationTarget?: boolean): Thenable<void>;
  }

  export function registerWebviewPanelSerializer(viewType: string, serializer: any): Disposable;
}

declare function fetch(url: string, init?: any): Promise<any>;
declare class TextDecoder {
  decode(input?: any, options?: any): string;
}
declare const acquireVsCodeApi: any;