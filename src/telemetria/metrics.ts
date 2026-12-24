import client from "prom-client";

export const register = new client.Registry();
client.collectDefaultMetrics({ register });

export const httpRequestDuration = new client.Histogram({
  name: "http_request_duration_seconds",
  help: "Duração das requisições HTTP em segundos",
  labelNames: ["method", "route", "status_code"],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [register],
});

export const pedidosCriadosTotal = new client.Counter({
  name: "pedidos_criados_total",
  help: "Total de pedidos criados pela API",
  registers: [register],
});

export const pedidosConfirmadosTotal = new client.Counter({
  name: "pedidos_confirmados_total",
  help: "Total de pedidos confirmados pelo worker",
  registers: [register],
});

export const cobrancasProcessadasTotal = new client.Counter({
  name: "cobrancas_processadas_total",
  help: "Total de cobranças processadas por resultado",
  labelNames: ["resultado"],
  registers: [register],
});

// Inicializa todas as séries em 0 na subida do processo
export function initBusinessMetrics(): void {
  pedidosCriadosTotal.inc(0);
  pedidosConfirmadosTotal.inc(0);
  cobrancasProcessadasTotal.inc({ resultado: "aprovada" }, 0);
  cobrancasProcessadasTotal.inc({ resultado: "recusada" }, 0);
  cobrancasProcessadasTotal.inc({ resultado: "falha" }, 0);
}
