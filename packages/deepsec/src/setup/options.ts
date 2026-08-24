import { defaultCredentialHeaderScheme, type ModelRoute } from "../auth/model-route.js";

export interface ModelRouteCliOptions {
  modelAuth?: "gateway" | "direct" | "custom" | "local" | "vertex";
  aiProvider?: string;
  aiApiKeyEnv?: string;
  aiBaseUrl?: string;
  aiCredentialHeader?: string;
  agent?: string;
  vertexProject?: string;
  vertexRegion?: string;
}

const VERTEX_DEFAULT_API_KEY_ENV: Record<string, string> = {
  "anthropic-vertex": "ANTHROPIC_VERTEX_PROJECT_ID",
  "google-vertex": "GOOGLE_CLOUD_PROJECT",
};

export function modelRouteFromCli(options: ModelRouteCliOptions): ModelRoute {
  const mode = options.modelAuth ?? "gateway";
  if (mode !== "gateway" && mode !== "direct" && mode !== "custom" && mode !== "local" && mode !== "vertex") {
    throw new Error("--model-auth must be gateway, direct, custom, local, or vertex");
  }
  if (mode === "gateway") return { mode, provider: "vercel" };
  if (mode === "local") return { mode, provider: "local" };
  if (mode === "vertex") {
    const provider =
      options.aiProvider ??
      (options.agent === "claude" || options.agent === "claude-agent-sdk"
        ? "anthropic-vertex"
        : options.agent === "pi"
          ? "google-vertex"
          : undefined);
    if (provider !== "anthropic-vertex" && provider !== "google-vertex") {
      throw new Error(
        "--model-auth vertex requires --ai-provider anthropic-vertex or google-vertex",
      );
    }
    return {
      mode,
      provider,
      apiKeyEnv: options.aiApiKeyEnv ?? VERTEX_DEFAULT_API_KEY_ENV[provider],
      vertexProject: options.vertexProject,
      vertexRegion: options.vertexRegion,
    };
  }
  const provider =
    options.aiProvider ??
    (options.agent === "claude" || options.agent === "claude-agent-sdk"
      ? "anthropic"
      : options.agent === "codex"
        ? "openai"
        : undefined);
  if (!provider) throw new Error(`--model-auth ${mode} requires --ai-provider`);
  if (mode === "direct") {
    return {
      mode,
      provider,
      apiKeyEnv: options.aiApiKeyEnv,
      baseUrl: options.aiBaseUrl,
    };
  }
  if (!options.aiApiKeyEnv || !options.aiBaseUrl || !options.aiCredentialHeader) {
    throw new Error(
      "--model-auth custom requires --ai-api-key-env, --ai-base-url, and --ai-credential-header",
    );
  }
  const [name, explicitScheme] = options.aiCredentialHeader.split(":");
  const scheme = explicitScheme ?? defaultCredentialHeaderScheme(name);
  if (scheme !== "bearer" && scheme !== "raw") {
    throw new Error("--ai-credential-header scheme must be bearer or raw");
  }
  return {
    mode,
    provider,
    apiKeyEnv: options.aiApiKeyEnv,
    baseUrl: options.aiBaseUrl,
    credentialHeader: { name, scheme },
  };
}
