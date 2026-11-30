import type { Analysis, AnalysisOptions, Message } from "./domain";
import { runModel } from "./firebase";

export async function analyzePrivate(
  messages: Message[],
  options?: AnalysisOptions,
): Promise<Analysis> {
  const analysis = await runModel(messages, "private", options);
  if (analysis.source !== "ON_DEVICE")
    throw new Error("Private analysis is unavailable on this device.");
  return analysis;
}
