import { context, propagation, ROOT_CONTEXT, Context } from "@opentelemetry/api";

export function injectTraceContext(carrier: Record<string, string> = {}): Record<string, string> {
  propagation.inject(context.active(), carrier);
  return carrier;
}

export function extractTraceContext(carrier: Record<string, string> = {}): Context {
  return propagation.extract(ROOT_CONTEXT, carrier);
}
