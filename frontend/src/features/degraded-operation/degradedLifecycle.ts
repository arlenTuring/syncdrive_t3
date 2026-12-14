import type { TFunction } from "i18next";
import i18n from "../../i18n";
import { zhOperations } from "../../i18n/locales/sections/operations.zh";
import type { ExecutionResponse, OperationStatus } from "./api";

const IN_EFFECT: ReadonlyArray<ExecutionResponse["execution_status"]> = [
  "activating",
  "active",
  "restoring",
];

export type DegradedSidePanel =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "plans" }
  | { kind: "impact"; execution: ExecutionResponse };

export function degradedSidePanel(
  status: { loading: boolean; value: OperationStatus | null; error: string | null },
  t: TFunction = i18n.t.bind(i18n),
): DegradedSidePanel {
  if (status.error) return { kind: "error", message: status.error };
  if (!status.value) return status.loading ? { kind: "loading" } : { kind: "error", message: t("degradedOp.modeUnknown") };
  if (status.value.mode === "unknown")
    return { kind: "error", message: t("degradedOp.statusInconsistent") };
  const execution = status.value.active_execution;
  if (execution && IN_EFFECT.includes(execution.execution_status))
    return { kind: "impact", execution };
  if (status.value.mode === "degraded")
    return { kind: "error", message: t("degradedOp.missingActiveRecord") };
  return { kind: "plans" };
}

export function isInEffect(execution: ExecutionResponse | null | undefined): boolean {
  return !!execution && IN_EFFECT.includes(execution.execution_status);
}

function compileZhPattern(zhTemplate: string): { regex: RegExp; names: string[] } {
  const names: string[] = [];
  const parts = zhTemplate.split(/\{\{(\w+)\}\}/g);
  let src = "^";
  for (let i = 0; i < parts.length; i += 1) {
    if (i % 2 === 0) src += parts[i].replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    else {
      names.push(parts[i]);
      const isTrailing = i === parts.length - 2 && parts[parts.length - 1] === "";
      src += isTrailing ? "(.+)" : "(.+?)";
    }
  }
  src += "$";
  return { regex: new RegExp(src), names };
}

const DEGRADED_TERM_KEY_BY_ZH = new Map<string, string>(
  Object.entries(zhOperations.degradedOp.backendTerms).map(([key, zh]) => [zh, key]),
);

const DEGRADED_PATTERNS = Object.entries(zhOperations.degradedOp.backendPatterns).map(
  ([key, zhTemplate]) => ({ key, ...compileZhPattern(zhTemplate) }),
);

const ZH_COMMA = String.fromCharCode(0x3001);

function translateSingleDegradedPieceEn(piece: string, t: TFunction, language: string): string {
  const trimmed = piece.trim();
  if (!trimmed) return piece;
  const termKey = DEGRADED_TERM_KEY_BY_ZH.get(trimmed);
  if (termKey) return t(`degradedOp.backendTerms.${termKey}`);
  for (const pat of DEGRADED_PATTERNS) {
    const match = pat.regex.exec(trimmed);
    if (!match) continue;
    const params: Record<string, string> = {};
    pat.names.forEach((name, idx) => {
      const val = match[idx + 1] ?? "";
      if (name === "head" || name === "state") {
        params[name] = translateSingleDegradedPieceEn(val, t, language);
      } else if (name === "failed") {
        params[name] = val.split(ZH_COMMA).join(t("common.listSeparator"));
      } else {
        params[name] = val;
      }
    });
    return t(`degradedOp.backendPatterns.${pat.key}`, params);
  }
  return trimmed;
}

export function translateDegradedBackendText(
  raw: string | null | undefined,
  t: TFunction,
  language: string,
): string {
  const text = String(raw ?? "").trim();
  if (!text) return "";
  if (!language.startsWith("en")) return text;
  const exact = translateSingleDegradedPieceEn(text, t, language);
  if (exact !== text) return exact;
  if (text.includes(ZH_COMMA)) {
    return text
      .split(ZH_COMMA)
      .map((part) => translateSingleDegradedPieceEn(part, t, language))
      .join(t("common.listSeparator"));
  }
  return text;
}
