import { trace } from "@opentelemetry/api";

type LogLevel = "info" | "warn" | "error";

export function log(
  level: LogLevel,
  service: string,
  msg: string,
  extra: Record<string, unknown> = {},
): void {
  const span = trace.getActiveSpan();
  const spanCtx = span?.spanContext();

  const entry: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level,
    service,
    msg,
    trace_id: spanCtx?.traceId ?? "",
    span_id: spanCtx?.spanId ?? "",
    ...extra,
  };

  console.log(JSON.stringify(entry));
}
