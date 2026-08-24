import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildClaudeEnv } from "../agents/claude-agent-sdk.js";

const KEYS = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "CLAUDE_CODE_USE_VERTEX",
  "ANTHROPIC_VERTEX_PROJECT_ID",
  "CLOUD_ML_REGION",
  "GOOGLE_APPLICATION_CREDENTIALS",
  "AWS_ACCESS_KEY_ID",
] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of KEYS) saved[k] = process.env[k];
  for (const k of KEYS) delete process.env[k];
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe("buildClaudeEnv Claude-on-Vertex passthrough", () => {
  it("forwards the Vertex env vars the Claude Agent SDK reads natively", () => {
    process.env.CLAUDE_CODE_USE_VERTEX = "1";
    process.env.ANTHROPIC_VERTEX_PROJECT_ID = "my-gcp-project";
    process.env.CLOUD_ML_REGION = "us-east5";
    process.env.GOOGLE_APPLICATION_CREDENTIALS = "/tmp/sa.json";

    const env = buildClaudeEnv();

    expect(env.CLAUDE_CODE_USE_VERTEX).toBe("1");
    expect(env.ANTHROPIC_VERTEX_PROJECT_ID).toBe("my-gcp-project");
    expect(env.CLOUD_ML_REGION).toBe("us-east5");
    expect(env.GOOGLE_APPLICATION_CREDENTIALS).toBe("/tmp/sa.json");
  });

  it("still drops unrelated cloud credentials not on the allowlist", () => {
    process.env.CLAUDE_CODE_USE_VERTEX = "1";
    process.env.AWS_ACCESS_KEY_ID = "leak-me-not";
    expect(buildClaudeEnv().AWS_ACCESS_KEY_ID).toBeUndefined();
  });

  it("omits the Vertex vars entirely when unset (ambient direct-Anthropic run)", () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-x";
    const env = buildClaudeEnv();
    expect(env.CLAUDE_CODE_USE_VERTEX).toBeUndefined();
    expect(env.ANTHROPIC_VERTEX_PROJECT_ID).toBeUndefined();
    expect(env.CLOUD_ML_REGION).toBeUndefined();
    expect(env.GOOGLE_APPLICATION_CREDENTIALS).toBeUndefined();
  });
});
