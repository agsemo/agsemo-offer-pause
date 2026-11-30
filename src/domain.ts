export type Message = { id: string; role: "me" | "them"; text: string };
export const actions = [
  "ADVANCE_PAYMENT",
  "LOCAL_EXECUTION",
  "ID_IN_CHAT",
] as const;
export type Action = (typeof actions)[number];
export type Finding = { messageId: string; action: Action; quote: string };
export type ModelResult = {
  scope: "understood" | "unclear" | "unsupported_language";
  findings: Finding[];
};
export type Analysis = {
  result: ModelResult;
  source: "ON_DEVICE" | "IN_CLOUD";
};

export type AnalysisOptions = {
  signal?: AbortSignal;
  onStatus?: (status: string) => void;
};
