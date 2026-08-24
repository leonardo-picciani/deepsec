import { describe, expect, it, vi } from "vitest";

function fakeInterface(answers: string[]) {
  const queue = [...answers];
  return {
    question: vi.fn(async () => queue.shift() ?? ""),
    close: vi.fn(),
  };
}

let nextAnswers: string[] = [];

vi.mock("node:readline/promises", () => ({
  createInterface: () => fakeInterface(nextAnswers),
}));

const { promptForModelRoute } = await import("../auth/model-route-prompt.js");

describe("promptForModelRoute", () => {
  it("builds a loopback custom route for a local model server preset", async () => {
    // menu choice "5", then base URL, provider name, credential env — all
    // blank to take the printed defaults.
    nextAnswers = ["5", "", "", ""];
    const choice = await promptForModelRoute();
    expect(choice).toEqual({
      route: {
        mode: "custom",
        provider: "ollama",
        apiKeyEnv: "OLLAMA_API_KEY",
        baseUrl: "http://127.0.0.1:11434/v1",
        credentialHeader: { name: "Authorization", scheme: "bearer" },
      },
      defaultAgent: "pi",
    });
  });

  it("honors a custom base URL and provider name for the local model server preset", async () => {
    nextAnswers = ["5", "http://127.0.0.1:8080/v1", "vllm", "VLLM_KEY"];
    const choice = await promptForModelRoute();
    expect(choice.route).toEqual({
      mode: "custom",
      provider: "vllm",
      apiKeyEnv: "VLLM_KEY",
      baseUrl: "http://127.0.0.1:8080/v1",
      credentialHeader: { name: "Authorization", scheme: "bearer" },
    });
  });

  it("builds an azure-openai-responses route from a resource name", async () => {
    nextAnswers = ["6", "my-resource", ""];
    const choice = await promptForModelRoute();
    expect(choice).toEqual({
      route: {
        mode: "custom",
        provider: "azure-openai-responses",
        apiKeyEnv: "AZURE_OPENAI_API_KEY",
        baseUrl: "https://my-resource.openai.azure.com/openai/v1",
        credentialHeader: { name: "Authorization", scheme: "bearer" },
      },
      defaultAgent: "pi",
    });
  });

  it("rejects an empty Azure resource name", async () => {
    nextAnswers = ["6", "  "];
    await expect(promptForModelRoute()).rejects.toThrow(/resource name is required/);
  });

  it("rejects an invalid credential environment variable name for the local server preset", async () => {
    nextAnswers = ["5", "", "", "not a valid name"];
    await expect(promptForModelRoute()).rejects.toThrow(/valid environment-variable name/);
  });
});
