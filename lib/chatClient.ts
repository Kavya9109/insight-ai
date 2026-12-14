// Browser helper: POST to /api/chat and stream the assistant's reply.

export type ChatTurn = { role: "user" | "assistant"; content: string };

export async function streamChat(
  messages: ChatTurn[],
  onToken: (full: string) => void,
  opts: { model?: "fast" | "smart"; signal?: AbortSignal } = {}
): Promise<string> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages, model: opts.model ?? "fast" }),
    signal: opts.signal,
  });

  if (!res.ok || !res.body) {
    throw new Error(`Chat request failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    full += decoder.decode(value, { stream: true });
    onToken(full);
  }
  return full;
}
