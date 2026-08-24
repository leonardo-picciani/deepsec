import { createInterface } from "node:readline/promises";
import type { ModelRoute } from "./model-route.js";

export interface InteractiveModelChoice {
  route: ModelRoute;
  defaultAgent?: "codex" | "claude" | "pi";
}

function assertValidEnvName(name: string, label: string): void {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
    throw new Error(`${label} must be a valid environment-variable name`);
  }
}

async function promptLocalModelServer(
  prompt: ReturnType<typeof createInterface>,
): Promise<InteractiveModelChoice> {
  const baseUrlAnswer = await prompt.question(
    "Local server base URL [http://127.0.0.1:11434/v1]: ",
  );
  const baseUrl = baseUrlAnswer.trim() || "http://127.0.0.1:11434/v1";
  const providerAnswer = await prompt.question("Provider name [ollama]: ");
  const provider = providerAnswer.trim() || "ollama";
  // Most local servers (Ollama, llama.cpp, LM Studio) don't check the key,
  // but the custom route still requires a non-empty credential env — any
  // placeholder value works.
  const envAnswer = await prompt.question(`Credential environment variable [${provider.toUpperCase()}_API_KEY]: `);
  const apiKeyEnv = envAnswer.trim() || `${provider.toUpperCase()}_API_KEY`;
  assertValidEnvName(apiKeyEnv, "Credential environment variable");
  return {
    route: {
      mode: "custom",
      provider,
      apiKeyEnv,
      baseUrl,
      credentialHeader: { name: "Authorization", scheme: "bearer" },
    },
    defaultAgent: "pi",
  };
}

async function promptAzureAiFoundry(
  prompt: ReturnType<typeof createInterface>,
): Promise<InteractiveModelChoice> {
  const resourceAnswer = await prompt.question(
    "Azure OpenAI resource name (the <name> in <name>.openai.azure.com): ",
  );
  const resourceName = resourceAnswer.trim();
  if (!resourceName) throw new Error("Azure OpenAI resource name is required");
  const envAnswer = await prompt.question("Credential environment variable [AZURE_OPENAI_API_KEY]: ");
  const apiKeyEnv = envAnswer.trim() || "AZURE_OPENAI_API_KEY";
  assertValidEnvName(apiKeyEnv, "Credential environment variable");
  return {
    route: {
      mode: "custom",
      // Matches @earendil-works/pi-ai's built-in "azure-openai-responses"
      // provider id — pi resolves the real Azure model catalog, auth, and
      // request format for it natively. The apiKeyEnv/credentialHeader
      // here only satisfy this route's own validation and preflight check;
      // pi reads AZURE_OPENAI_API_KEY (and AZURE_OPENAI_RESOURCE_NAME /
      // AZURE_OPENAI_API_VERSION) directly from the environment.
      provider: "azure-openai-responses",
      apiKeyEnv,
      baseUrl: `https://${resourceName}.openai.azure.com/openai/v1`,
      credentialHeader: { name: "Authorization", scheme: "bearer" },
    },
    defaultAgent: "pi",
  };
}

async function promptClaudeOnVertex(
  prompt: ReturnType<typeof createInterface>,
): Promise<InteractiveModelChoice> {
  const projectAnswer = await prompt.question("Google Cloud project id: ");
  const vertexProject = projectAnswer.trim();
  if (!vertexProject) throw new Error("Google Cloud project id is required");
  const regionAnswer = await prompt.question("Google Cloud region [us-east5]: ");
  const vertexRegion = regionAnswer.trim() || "us-east5";
  console.log(
    "  Requires `gcloud auth application-default login` (or GOOGLE_APPLICATION_CREDENTIALS\n" +
      "  pointing at a service-account key) and Claude access enabled in Vertex Model Garden.",
  );
  return {
    route: {
      mode: "vertex",
      provider: "anthropic-vertex",
      apiKeyEnv: "ANTHROPIC_VERTEX_PROJECT_ID",
      vertexProject,
      vertexRegion,
    },
    defaultAgent: "claude",
  };
}

async function promptGeminiOnVertex(
  prompt: ReturnType<typeof createInterface>,
): Promise<InteractiveModelChoice> {
  const projectAnswer = await prompt.question("Google Cloud project id: ");
  const vertexProject = projectAnswer.trim();
  if (!vertexProject) throw new Error("Google Cloud project id is required");
  const regionAnswer = await prompt.question("Google Cloud region [us-central1]: ");
  const vertexRegion = regionAnswer.trim() || "us-central1";
  console.log(
    "  Requires `gcloud auth application-default login` (or GOOGLE_APPLICATION_CREDENTIALS\n" +
      "  pointing at a service-account key). Pick a Gemini model id from Pi's built-in\n" +
      "  google-vertex catalog when prompted for --model.",
  );
  return {
    route: {
      mode: "vertex",
      provider: "google-vertex",
      apiKeyEnv: "GOOGLE_CLOUD_PROJECT",
      vertexProject,
      vertexRegion,
    },
    defaultAgent: "pi",
  };
}

export async function promptForModelRoute(): Promise<InteractiveModelChoice> {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log("\nChoose how Deepsec should access an AI model:");
    console.log("  1. Vercel AI Gateway using the linked project's identity (recommended)");
    console.log("  2. My OpenAI API key");
    console.log("  3. My Anthropic API key");
    console.log("  4. Use local subscriptions (claude/codex already logged in on this machine)");
    console.log("  5. A local model server (Ollama, vLLM, llama.cpp, LM Studio, ...)");
    console.log("  6. Microsoft Azure AI Foundry (Azure OpenAI)");
    console.log("  7. Google Vertex AI — Claude (via --agent claude)");
    console.log("  8. Google Vertex AI — Gemini (via --agent pi)");
    const answer = (await prompt.question("\nModel access [1]: ")).trim() || "1";
    if (answer === "1") return { route: { mode: "gateway", provider: "vercel" } };
    if (answer === "4") return { route: { mode: "local", provider: "local" } };
    if (answer === "5") return promptLocalModelServer(prompt);
    if (answer === "6") return promptAzureAiFoundry(prompt);
    if (answer === "7") return promptClaudeOnVertex(prompt);
    if (answer === "8") return promptGeminiOnVertex(prompt);
    if (answer !== "2" && answer !== "3") throw new Error("Invalid model access selection");
    const openai = answer === "2";
    const defaultEnv = openai ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY";
    const envAnswer = await prompt.question(`Credential environment variable [${defaultEnv}]: `);
    const apiKeyEnv = envAnswer.trim() || defaultEnv;
    assertValidEnvName(apiKeyEnv, "Credential environment variable");
    return {
      route: {
        mode: "direct",
        provider: openai ? "openai" : "anthropic",
        apiKeyEnv,
      },
      defaultAgent: openai ? "codex" : "claude",
    };
  } finally {
    prompt.close();
  }
}
