// Back-compat shim. The real client now lives in lib/llm.ts and is
// engine-agnostic (Ollama native or OpenAI-compatible / llama.cpp).
// Existing imports of `ollamaChat` / `streamOllamaChat` keep working.

export {
  streamChat as streamOllamaChat,
  chat as ollamaChat,
  getLlmStatus as getOllamaStatus,
  stripThinking,
  stripThinkStream,
  LLM_HOST as OLLAMA_HOST,
  CHAT_MODEL,
  WEBSITE_MODEL,
  ANALYSIS_MODEL,
  SUMMARY_MODEL,
  FAST_MODEL,
  SMART_MODEL,
  DEFAULT_MODEL,
} from "@/lib/llm";

export type {
  ChatRole,
  ChatMessage,
  ChatOptions as OllamaChatOptions,
} from "@/lib/llm";
