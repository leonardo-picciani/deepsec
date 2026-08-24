import { describe, expect, it, vi } from "vitest";
import { applyResolvedModelRoute, resolveModelRoute } from "../auth/model-route.js";

describe("resolveModelRoute", () => {
  it("refuses to resolve a local-subscription route to a brokered credential", async () => {
    await expect(
      resolveModelRoute({ mode: "local", provider: "local" }, { agentType: "codex", env: {} }),
    ).rejects.toThrow(/machine-wide agent logins/);
  });

  it("still rejects an explicitly selected route that is incompatible with the harness", async () => {
    await expect(
      resolveModelRoute(
        { mode: "direct", provider: "openai" },
        { agentType: "claude-agent-sdk", env: { OPENAI_API_KEY: "secret" } },
      ),
    ).rejects.toThrow(/not compatible with --agent claude/);
  });

  it("uses OIDC only for an explicitly selected gateway route", async () => {
    const getOidcToken = vi.fn(async () => "oidc-secret");
    const resolved = await resolveModelRoute(
      { mode: "gateway", provider: "vercel" },
      { agentType: "codex", env: { VERCEL_OIDC_TOKEN: "jwt" }, getOidcToken },
    );
    expect(getOidcToken).toHaveBeenCalledOnce();
    expect(resolved.environment.OPENAI_API_KEY).toBe("oidc-secret");
    expect(resolved.broker.host).toBe("ai-gateway.vercel.sh");
    expect(resolved.broker.placeholderEnv).toBe("AI_GATEWAY_API_KEY");
  });

  it("does not fall back from a selected direct route to ambient Gateway", async () => {
    await expect(
      resolveModelRoute(
        { mode: "direct", provider: "anthropic", apiKeyEnv: "MY_ANTHROPIC_KEY" },
        {
          agentType: "claude-agent-sdk",
          env: { AI_GATEWAY_API_KEY: "must-not-win", VERCEL_OIDC_TOKEN: "also-no" },
        },
      ),
    ).rejects.toThrow(/MY_ANTHROPIC_KEY/);
  });

  it("supports a provider-specific raw custom header", async () => {
    const resolved = await resolveModelRoute(
      {
        mode: "custom",
        provider: "martian",
        apiKeyEnv: "MARTIAN_KEY",
        baseUrl: "https://api.martian.example/v1",
        credentialHeader: { name: "X-Api-Key", scheme: "raw" },
      },
      { agentType: "pi", env: { MARTIAN_KEY: "secret" } },
    );
    expect(resolved.broker).toEqual({
      host: "api.martian.example",
      placeholderEnv: "MARTIAN_KEY",
      header: { name: "x-api-key", value: "secret" },
    });
  });

  it("uses x-api-key for direct Anthropic credentials", async () => {
    const resolved = await resolveModelRoute(
      { mode: "direct", provider: "anthropic" },
      { agentType: "claude-agent-sdk", env: { ANTHROPIC_API_KEY: "sk-ant" } },
    );
    expect(resolved.environment.ANTHROPIC_API_KEY).toBe("sk-ant");
    expect(resolved.broker.placeholderEnv).toBe("ANTHROPIC_API_KEY");
    expect(resolved.broker.header).toEqual({ name: "x-api-key", value: "sk-ant" });
  });

  it("removes a stale Gateway bearer token for direct Anthropic", async () => {
    const env = {
      ANTHROPIC_API_KEY: "sk-ant",
      ANTHROPIC_AUTH_TOKEN: "stale-gateway-token",
      ANTHROPIC_BASE_URL: "https://ai-gateway.vercel.sh",
    };
    const resolved = await resolveModelRoute(
      { mode: "direct", provider: "anthropic" },
      { agentType: "claude-agent-sdk", env },
    );
    applyResolvedModelRoute(resolved, env);
    expect(env.ANTHROPIC_AUTH_TOKEN).toBeUndefined();
    expect(env.ANTHROPIC_BASE_URL).toBe("https://api.anthropic.com");
  });

  it("preserves the in-sandbox Claude proxy when reapplying a route", async () => {
    const env = {
      AI_GATEWAY_API_KEY: "brokered-placeholder",
      ANTHROPIC_BASE_URL: "http://127.0.0.1:8787",
      ANTHROPIC_UPSTREAM_BASE_URL: "https://ai-gateway.vercel.sh",
    };
    const resolved = await resolveModelRoute(
      { mode: "gateway", provider: "vercel" },
      { agentType: "claude-agent-sdk", env },
    );
    applyResolvedModelRoute(resolved, env);
    expect(env.ANTHROPIC_BASE_URL).toBe("http://127.0.0.1:8787");
    expect(env.ANTHROPIC_UPSTREAM_BASE_URL).toBe("https://ai-gateway.vercel.sh");
  });

  it("rejects insecure custom endpoints", async () => {
    await expect(
      resolveModelRoute(
        {
          mode: "custom",
          provider: "x",
          apiKeyEnv: "X_KEY",
          baseUrl: "http://provider.example",
          credentialHeader: { name: "Authorization", scheme: "bearer" },
        },
        { agentType: "pi", env: { X_KEY: "secret" } },
      ),
    ).rejects.toThrow(/https/);
  });

  it("allows a loopback http endpoint for a local model server (e.g. Ollama)", async () => {
    const resolved = await resolveModelRoute(
      {
        mode: "custom",
        provider: "ollama",
        apiKeyEnv: "OLLAMA_API_KEY",
        baseUrl: "http://127.0.0.1:11434/v1",
        credentialHeader: { name: "Authorization", scheme: "bearer" },
      },
      { agentType: "pi", env: { OLLAMA_API_KEY: "ollama-local" } },
    );
    expect(resolved.broker).toEqual({
      host: "127.0.0.1",
      placeholderEnv: "OLLAMA_API_KEY",
      header: { name: "authorization", value: "Bearer ollama-local" },
    });
  });

  it("allows the localhost hostname spelling for a loopback endpoint", async () => {
    const resolved = await resolveModelRoute(
      {
        mode: "custom",
        provider: "ollama",
        apiKeyEnv: "OLLAMA_API_KEY",
        baseUrl: "http://localhost:11434/v1",
        credentialHeader: { name: "Authorization", scheme: "bearer" },
      },
      { agentType: "pi", env: { OLLAMA_API_KEY: "ollama-local" } },
    );
    expect(resolved.broker.host).toBe("localhost");
  });

  it("resolves an azure-openai-responses route built from a resource name", async () => {
    const resolved = await resolveModelRoute(
      {
        mode: "custom",
        provider: "azure-openai-responses",
        apiKeyEnv: "AZURE_OPENAI_API_KEY",
        baseUrl: "https://my-resource.openai.azure.com/openai/v1",
        credentialHeader: { name: "Authorization", scheme: "bearer" },
      },
      { agentType: "pi", env: { AZURE_OPENAI_API_KEY: "azure-secret" } },
    );
    expect(resolved.broker).toEqual({
      host: "my-resource.openai.azure.com",
      placeholderEnv: "AZURE_OPENAI_API_KEY",
      header: { name: "authorization", value: "Bearer azure-secret" },
    });
  });

  it("still rejects a non-loopback http endpoint", async () => {
    await expect(
      resolveModelRoute(
        {
          mode: "custom",
          provider: "ollama",
          apiKeyEnv: "OLLAMA_API_KEY",
          baseUrl: "http://192.168.1.50:11434/v1",
          credentialHeader: { name: "Authorization", scheme: "bearer" },
        },
        { agentType: "pi", env: { OLLAMA_API_KEY: "ollama-local" } },
      ),
    ).rejects.toThrow(/https/);
  });

  it("resolves Claude-on-Vertex from explicit vertexProject/vertexRegion", async () => {
    const resolved = await resolveModelRoute(
      { mode: "vertex", provider: "anthropic-vertex", vertexProject: "my-project", vertexRegion: "us-east5" },
      { agentType: "claude-agent-sdk", env: {} },
    );
    expect(resolved.environment).toEqual({
      CLAUDE_CODE_USE_VERTEX: "1",
      ANTHROPIC_VERTEX_PROJECT_ID: "my-project",
      CLOUD_ML_REGION: "us-east5",
    });
    expect(resolved.credentialEnv).toBe("ANTHROPIC_VERTEX_PROJECT_ID");
  });

  it("falls back to ambient ANTHROPIC_VERTEX_PROJECT_ID/CLOUD_ML_REGION for Claude-on-Vertex", async () => {
    const resolved = await resolveModelRoute(
      { mode: "vertex", provider: "anthropic-vertex" },
      {
        agentType: "claude-agent-sdk",
        env: { ANTHROPIC_VERTEX_PROJECT_ID: "env-project", CLOUD_ML_REGION: "europe-west1" },
      },
    );
    expect(resolved.environment.ANTHROPIC_VERTEX_PROJECT_ID).toBe("env-project");
    expect(resolved.environment.CLOUD_ML_REGION).toBe("europe-west1");
  });

  it("rejects anthropic-vertex for an agent other than claude", async () => {
    await expect(
      resolveModelRoute(
        { mode: "vertex", provider: "anthropic-vertex", vertexProject: "p", vertexRegion: "r" },
        { agentType: "pi", env: {} },
      ),
    ).rejects.toThrow(/require --agent claude/);
  });

  it("resolves Gemini-on-Vertex (google-vertex) for --agent pi", async () => {
    const resolved = await resolveModelRoute(
      { mode: "vertex", provider: "google-vertex", vertexProject: "my-project", vertexRegion: "us-central1" },
      { agentType: "pi", env: {} },
    );
    expect(resolved.environment).toEqual({
      GOOGLE_CLOUD_PROJECT: "my-project",
      GOOGLE_CLOUD_LOCATION: "us-central1",
    });
  });

  it("rejects google-vertex for an agent other than pi", async () => {
    await expect(
      resolveModelRoute(
        { mode: "vertex", provider: "google-vertex", vertexProject: "p", vertexRegion: "r" },
        { agentType: "claude-agent-sdk", env: {} },
      ),
    ).rejects.toThrow(/require --agent pi/);
  });

  it("requires a project for a vertex route", async () => {
    await expect(
      resolveModelRoute(
        { mode: "vertex", provider: "anthropic-vertex", vertexRegion: "us-east5" },
        { agentType: "claude-agent-sdk", env: {} },
      ),
    ).rejects.toThrow(/ANTHROPIC_VERTEX_PROJECT_ID/);
  });

  it("requires a region for a vertex route", async () => {
    await expect(
      resolveModelRoute(
        { mode: "vertex", provider: "google-vertex", vertexProject: "p" },
        { agentType: "pi", env: {} },
      ),
    ).rejects.toThrow(/GOOGLE_CLOUD_LOCATION/);
  });

  it("rejects a vertex route inside Sandbox", async () => {
    await expect(
      resolveModelRoute(
        { mode: "vertex", provider: "anthropic-vertex", vertexProject: "p", vertexRegion: "r" },
        { agentType: "claude-agent-sdk", env: {}, inSandbox: true },
      ),
    ).rejects.toThrow(/not yet.*supported in Vercel Sandbox/);
  });
});
