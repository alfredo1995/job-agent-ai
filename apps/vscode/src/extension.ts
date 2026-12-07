import * as vscode from "vscode";
import { ConfigStorage } from "@/config/storage";
import { createProvider } from "@/providers";
import { PROVIDER_CONFIGS, AIProvider } from "@/types";
import { SettingsPanel } from "@/webview/settings";

export function activate(context: vscode.ExtensionContext): void {
  const storage = new ConfigStorage(context);

  const disposable = vscode.Disposable.from(
    vscode.commands.registerCommand("ai-coding-agent.showSettings", async () => {
      SettingsPanel.show(context, storage);
    }),

    vscode.commands.registerCommand("ai-coding-agent.chat", async () => {
      await handleChat(storage, "user");
    }),

    vscode.commands.registerCommand("ai-coding-agent.explain", async () => {
      await handleExplain(storage);
    }),

    vscode.commands.registerCommand("ai-coding-agent.refactor", async () => {
      await handleRefactor(storage);
    }),

    vscode.commands.registerCommand("ai-coding-agent.generateTests", async () => {
      await handleGenerateTests(storage);
    }),
  );

  context.subscriptions.push(disposable);

  vscode.window.showInformationMessage(
    "AI Coding Agent ativado. Use a paleta de comandos para começar.",
  );
}

async function getConfig(storage: ConfigStorage) {
  const raw = vscode.workspace.getConfiguration("ai-coding-agent");
  const provider = (raw.get<AIProvider>("provider", "openrouter") ?? "openrouter") as AIProvider;
  const model = (raw.get<string>("model", "") ?? "") as string;
  const temperature = (raw.get<number>("temperature", 0.7) ?? 0.7) as number;
  const maxTokens = (raw.get<number>("maxTokens", 4096) ?? 4096) as number;
  const baseUrl = (raw.get<string>("baseUrl", "") ?? "") as string;

  const apiKey = await storage.resolveApiKey({
    provider,
    apiKey: "",
    model,
    baseUrl: baseUrl || undefined,
    temperature,
    maxTokens,
  });

  return { provider, apiKey, model, baseUrl: baseUrl || undefined, temperature, maxTokens };
}

async function handleChat(storage: ConfigStorage, mode: "user" | "selection" = "user") {
  try {
    const config = await getConfig(storage);
    const provider = createProvider(
      config.provider,
      config.apiKey,
      config.model,
      config.baseUrl ?? "",
      config.temperature,
      config.maxTokens,
    );

    const editor = vscode.window.activeTextEditor;
    let contextCode = "";
    if (editor && mode === "selection") {
      const selection = editor.selection;
      contextCode = editor.document.getText(selection);
    }

    const prompt = mode === "selection"
      ? `Analise o seguinte código e responda em português:\n\n\`\`\`\n${contextCode}\n\`\`\``
      : "";

    const messages = [
      { role: "system" as const, content: "Você é um assistente de programação especializado. Responda em português." },
      { role: "user" as const, content: prompt || "Olá! Como você pode me ajudar hoje?" },
    ];

    const response = await provider.chat({ messages, model: config.model });
    const content = response.choices?.[0]?.message?.content ?? "Sem resposta.";

    await vscode.window.showInformationMessage(content, { modal: true });
  } catch (error) {
    vscode.window.showErrorMessage(
      `AI Coding Agent: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function handleExplain(storage: ConfigStorage) {
  try {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      vscode.window.showWarningMessage("Nenhum editor ativo.");
      return;
    }

    const selection = editor.selection;
    const code = editor.document.getText(selection);

    if (!code.trim()) {
      vscode.window.showWarningMessage("Nenhum código selecionado.");
      return;
    }

    const config = await getConfig(storage);
    const provider = createProvider(
      config.provider,
      config.apiKey,
      config.model,
      config.baseUrl ?? "",
      config.temperature,
      config.maxTokens,
    );

    const messages = [
      { role: "system" as const, content: "Você é um especialista em explicação de código. Explique o código fornecido de forma clara e didática em português." },
      { role: "user" as const, content: `Explique este código:\n\n\`\`\`\n${code}\n\`\`\`` },
    ];

    const response = await provider.chat({ messages, model: config.model });
    const content = response.choices?.[0]?.message?.content ?? "Sem resposta.";

    await vscode.window.showInformationMessage(content, { modal: true });
  } catch (error) {
    vscode.window.showErrorMessage(
      `AI Coding Agent: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function handleRefactor(storage: ConfigStorage) {
  try {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      vscode.window.showWarningMessage("Nenhum editor ativo.");
      return;
    }

    const selection = editor.selection;
    const code = editor.document.getText(selection);

    if (!code.trim()) {
      vscode.window.showWarningMessage("Nenhum código selecionado.");
      return;
    }

    const config = await getConfig(storage);
    const provider = createProvider(
      config.provider,
      config.apiKey,
      config.model,
      config.baseUrl ?? "",
      config.temperature,
      config.maxTokens,
    );

    const messages = [
      { role: "system" as const, content: "Você é um especialista em refatoração de código. Sugira melhorias e forneça a versão refatorada em português." },
      { role: "user" as const, content: `Refatore este código:\n\n\`\`\`\n${code}\n\`\`\`` },
    ];

    const response = await provider.chat({ messages, model: config.model });
    const content = response.choices?.[0]?.message?.content ?? "Sem resposta.";

    await vscode.window.showInformationMessage(content, { modal: true });
  } catch (error) {
    vscode.window.showErrorMessage(
      `AI Coding Agent: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function handleGenerateTests(storage: ConfigStorage) {
  try {
    const editor = vscode.window.activeTextEditor;
    if (!editor) {
      vscode.window.showWarningMessage("Nenhum editor ativo.");
      return;
    }

    const selection = editor.selection;
    const code = editor.document.getText(selection);

    if (!code.trim()) {
      vscode.window.showWarningMessage("Nenhum código selecionado.");
      return;
    }

    const config = await getConfig(storage);
    const provider = createProvider(
      config.provider,
      config.apiKey,
      config.model,
      config.baseUrl ?? "",
      config.temperature,
      config.maxTokens,
    );

    const messages = [
      { role: "system" as const, content: "Você é um especialista em testes de software. Gere testes unitários abrangentes para o código fornecido em português." },
      { role: "user" as const, content: `Gere testes para este código:\n\n\`\`\`\n${code}\n\`\`\`` },
    ];

    const response = await provider.chat({ messages, model: config.model });
    const content = response.choices?.[0]?.message?.content ?? "Sem resposta.";

    await vscode.window.showInformationMessage(content, { modal: true });
  } catch (error) {
    vscode.window.showErrorMessage(
      `AI Coding Agent: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

export function deactivate(): void {
  // No cleanup needed
}