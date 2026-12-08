import * as vscode from "vscode";
import { ConfigStorage } from "@/config/storage";
import { PROVIDER_CONFIGS, AIProvider } from "@/types";

export class SettingsPanel {
  public static currentPanel: SettingsPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private readonly context: vscode.ExtensionContext;
  private readonly storage: ConfigStorage;
  private disposables: vscode.Disposable[] = [];

  private constructor(context: vscode.ExtensionContext, storage: ConfigStorage) {
    this.context = context;
    this.storage = storage;

    this.panel = vscode.window.createWebviewPanel(
      "ai-coding-agent-settings",
      "AI Coding Agent - Configurações",
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
      },
    );

    this.panel.webview.html = this.getHtmlContent();
    this.panel.onDidDispose(() => this.dispose(), null, this.disposables);
    this.panel.webview.onDidReceiveMessage(
      (message) => this.handleMessage(message),
      null,
      this.disposables,
    );
  }

  public static show(context: vscode.ExtensionContext, storage: ConfigStorage): void {
    if (SettingsPanel.currentPanel) {
      SettingsPanel.currentPanel.panel.reveal(vscode.ViewColumn.One);
      return;
    }

    SettingsPanel.currentPanel = new SettingsPanel(context, storage);
  }

  private async handleMessage(message: Record<string, unknown>): Promise<void> {
    switch (message.type) {
      case "saveConfig": {
        const config = vscode.workspace.getConfiguration("ai-coding-agent");
        await config.update("provider", message.provider as string, true);
        await config.update("model", message.model as string, true);
        await config.update("temperature", message.temperature as number, true);
        await config.update("maxTokens", message.maxTokens as number, true);
        await config.update("baseUrl", message.baseUrl as string, true);

        if (message.apiKey) {
          await this.storage.setApiKey(message.provider as string, message.apiKey as string);
        }

        vscode.window.showInformationMessage("Configurações salvas com sucesso.");
        break;
      }
      case "getConfig": {
        const raw = vscode.workspace.getConfiguration("ai-coding-agent");
        const providers = Object.entries(PROVIDER_CONFIGS).map(([id, cfg]) => ({
          id: id as AIProvider,
          name: cfg.name,
          defaultBaseUrl: cfg.defaultBaseUrl,
          defaultModel: cfg.defaultModel,
          requiresApiKey: cfg.requiresApiKey,
        }));

        this.panel.webview.postMessage({
          type: "configData",
          provider: raw.get<AIProvider>("provider", "openrouter"),
          model: raw.get<string>("model", ""),
          baseUrl: raw.get<string>("baseUrl", ""),
          temperature: raw.get<number>("temperature", 0.7),
          maxTokens: raw.get<number>("maxTokens", 4096),
          providers,
        });
        break;
      }
    }
  }

  private getHtmlContent(): string {
    const providersJson = JSON.stringify(
      Object.entries(PROVIDER_CONFIGS).map(([id, cfg]) => ({
        id,
        name: cfg.name,
        defaultBaseUrl: cfg.defaultBaseUrl,
        defaultModel: cfg.defaultModel,
        requiresApiKey: cfg.requiresApiKey,
      })),
    );

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AI Coding Agent - Configurações</title>
  <style>
    :root { --vscode-background: #1e1e1e; --vscode-foreground: #cccccc; --vscode-input-background: #3c3c3c; --vscode-input-border: #6a6a6a; --vscode-button-background: #0e639c; --vscode-button-foreground: #ffffff; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: var(--vscode-background); color: var(--vscode-foreground); padding: 24px; margin: 0; }
    h1 { font-size: 20px; margin-bottom: 24px; color: #ffffff; }
    .form-group { margin-bottom: 16px; }
    label { display: block; margin-bottom: 6px; font-size: 14px; font-weight: 500; }
    select, input[type="text"], input[type="number"], input[type="password"] { width: 100%; padding: 8px; font-size: 14px; background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border); color: var(--vscode-foreground); border-radius: 4px; box-sizing: border-box; }
    select option { background: var(--vscode-background); color: var(--vscode-foreground); }
    .btn { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 10px 20px; font-size: 14px; border-radius: 4px; cursor: pointer; font-weight: 500; }
    .btn:hover { opacity: 0.9; }
    .btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .provider-hint { font-size: 12px; color: #888; margin-top: 4px; }
    .api-key-input { position: relative; }
    .api-key-toggle { position: absolute; right: 8px; top: 34px; background: none; border: none; color: #888; cursor: pointer; font-size: 16px; }
    .api-key-toggle:hover { color: #ffffff; }
    .status { margin-top: 16px; padding: 12px; border-radius: 4px; font-size: 13px; }
    .status.success { background: #0e639c22; color: #4fc3f7; border: 1px solid #0e639c44; }
    .status.error { background: #a4262c22; color: #f48771; border: 1px solid #a4262c44; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <h1>AI Coding Agent - Configurações</h1>
  <div id="status" class="status hidden"></div>

  <form id="configForm">
    <div class="form-group">
      <label for="provider">Provedor de IA</label>
      <select id="provider" name="provider"></select>
      <div class="provider-hint" id="providerHint"></div>
    </div>

    <div class="form-group">
      <label for="apiKey">Chave de API</label>
      <div class="api-key-input">
        <input type="password" id="apiKey" name="apiKey" placeholder="Digite sua chave de API" />
        <button type="button" class="api-key-toggle" id="toggleApiKey">👁</button>
      </div>
      <div class="provider-hint">Armazenada com segurança no cofre de credenciais do VS Code.</div>
    </div>

    <div class="form-group">
      <label for="model">Modelo</label>
      <input type="text" id="model" name="model" placeholder="Ex: openai/gpt-oss-120b" />
    </div>

    <div class="form-group">
      <label for="baseUrl">URL Base (opcional)</label>
      <input type="text" id="baseUrl" name="baseUrl" placeholder="Ex: https://api.openai.com/v1" />
    </div>

    <div class="form-group">
      <label for="temperature">Temperatura</label>
      <input type="number" id="temperature" name="temperature" min="0" max="2" step="0.1" value="0.7" />
    </div>

    <div class="form-group">
      <label for="maxTokens">Máximo de Tokens</label>
      <input type="number" id="maxTokens" name="maxTokens" min="1" value="4096" />
    </div>

    <button type="submit" class="btn" id="saveBtn">Salvar Configurações</button>
  </form>

  <script>
    const vscode = acquireVsCodeApi();
    const PROVIDERS = ${providersJson};
    let currentProvider = "openrouter";

    window.addEventListener("DOMContentLoaded", () => {
      vscode.postMessage({ type: "getConfig" });

      document.getElementById("toggleApiKey").addEventListener("click", () => {
        const input = document.getElementById("apiKey");
        input.type = input.type === "password" ? "text" : "password";
      });

      document.getElementById("configForm").addEventListener("submit", (e) => {
        e.preventDefault();
        const formData = new FormData(document.getElementById("configForm"));
        const data = Object.fromEntries(formData.entries());
        vscode.postMessage({ type: "saveConfig", ...data });
      });

      document.getElementById("provider").addEventListener("change", (e) => {
        currentProvider = e.target.value;
        updateHint(currentProvider);
      });
    });

    window.addEventListener("message", (event) => {
      const msg = event.data;
      if (msg.type === "configData") {
        const providerSelect = document.getElementById("provider");
        providerSelect.innerHTML = msg.providers.map(p => \`<option value="\${p.id}" \${p.id === msg.provider ? "selected" : ""}>\${p.name}</option>\`).join("");
        document.getElementById("apiKey").value = "";
        document.getElementById("model").value = msg.model;
        document.getElementById("baseUrl").value = msg.baseUrl;
        document.getElementById("temperature").value = msg.temperature;
        document.getElementById("maxTokens").value = msg.maxTokens;
        currentProvider = msg.provider;
        updateHint(msg.provider);
        showStatus("Configurações carregadas.", "success");
      }
    });

    function updateHint(providerId) {
      const hint = document.getElementById("providerHint");
      const cfg = PROVIDERS.find(p => p.id === providerId);
      if (cfg) {
        hint.textContent = \`\${cfg.name} - Modelo padrão: \${cfg.defaultModel} \${cfg.requiresApiKey ? "- Chave de API obrigatória" : "- Sem chave necessária"}\`;
      }
    }

    function showStatus(text, type) {
      const status = document.getElementById("status");
      status.textContent = text;
      status.className = "status " + type;
      status.classList.remove("hidden");
      setTimeout(() => status.classList.add("hidden"), 5000);
    }
  </script>
</body>
</html>`;
  }

  private dispose(): void {
    SettingsPanel.currentPanel = undefined;
    this.panel.dispose();
    while (this.disposables.length) {
      this.disposables.pop()?.dispose();
    }
  }
}