# Do sintoma ao post-mortem — Observabilidade e SRE

Implementação completa da instrumentação (logs correlacionados com trace, spans manuais, propagação W3C Trace Context pela fila Redis, correção de cardinalidade e métricas de negócio), dashboard versionado no Grafana, regra de alerta derivada de SLO no Prometheus e post-mortem do incidente reportado pelo financeiro.

## Como rodar

```bash
cp .env.example .env
docker compose up -d
```

Verifique os serviços:

```bash
curl -s http://localhost:8080/health
curl -s http://localhost:8081/health
```

* API: `http://localhost:8080`
* Worker: `http://localhost:8081`
* Jaeger: `http://localhost:16686`
* Prometheus: `http://localhost:9090` (`http://localhost:9090/rules` para ver `FalhaEmCobrancas`)
* Grafana: `http://localhost:3000` (dashboard `Pedidos` já provisionado)
* Receptor de alertas: `http://localhost:9099`

Para gerar carga:

```bash
# Cenário saudável (alerta NÃO deve disparar)
docker compose run --rm carga normal

# Cenário da queixa do financeiro (alerta DEVE disparar)
docker compose run --rm carga cenario-a
```

## Equivalências com o curso

| Pilar | Curso (Java) | Este projeto (TypeScript) |
| --- | --- | --- |
| Métricas | Micrometer + Spring Boot Actuator (`/actuator/prometheus`) | `prom-client` expondo `/metrics` em `api` e `worker` |
| Tracing | OpenTelemetry Bridge / Micrometer Tracing | `@opentelemetry/sdk-node` + `@opentelemetry/api` exportando via OTLP para o Jaeger |
| Logs estruturados | Logback JSON / SLF4J MDC (`traceId`, `spanId`) | Logger JSON próprio em `src/telemetria/logger.ts` lendo o span ativo do `@opentelemetry/api` |
| Propagação de contexto | W3C Trace Context via `TextMapPropagator` (Kafka/HTTP) | `propagation.inject` / `propagation.extract` do `@opentelemetry/api` sobre a fila Redis |

## Decisões técnicas

* **Erro de cardinalidade corrigido:** o histograma `http_request_duration_seconds` usava `req.originalUrl` / caminho concreto (ex.: `/produtos/42`), o que criaria uma série temporal nova no Prometheus para cada ID distinto e esgotaria a memória em produção; foi corrigido para usar o **template de rota** (`req.route?.path`, ex.: `/produtos/:id`).
* **Métricas de negócio:**
  * `pedidos_criados_total` (Counter): conta pedidos recebidos e gravados como pendentes na `api`.
  * `pedidos_confirmados_total` (Counter): conta pedidos atualizados para confirmados no `worker`.
  * `cobrancas_processadas_total` (Counter com label `resultado`: `aprovada`, `recusada`, `falha`): acompanha o desfecho real da cobrança e expõe quando há falhas mascaradas por pedidos confirmados.
  * Todos os três contadores (incluindo cada valor de `resultado`) são inicializados em `0` na subida do processo.
* **Dashboard `Pedidos` (`grafana/provisioning/dashboards/pedidos.json`):**
  1. **Taxa de Falha em Cobranças (%)** — responde: *o sistema está com erro?*
  2. **Latência HTTP p95 (s)** — responde: *o sistema está lento?*
  3. **Pedidos Criados vs Confirmados (por min)** — responde: *o dinheiro está entrando?*
  4. **Cobranças por Resultado (aprovada / recusada / falha)** — responde: *o dinheiro está entrando?* e *o sistema está com erro?*

## SLO e alerta

* **SLI:** proporção de cobranças processadas sem falha técnica (`aprovada` ou `recusada` legítima) sobre o total de cobranças processadas.
  ```promql
  1 - (
    sum(rate(cobrancas_processadas_total{resultado="falha"}[2m]))
    /
    clamp_min(sum(rate(cobrancas_processadas_total[2m])), 1e-9)
  )
  ```
* **SLO:** **99,0%** das cobranças processadas sem falha técnica em uma janela móvel de **30 dias**, o que implica um **error budget de 1,0%** (`0,01`).
* **Derivação do alerta (`FalhaEmCobrancas`):** como o error budget é de `1%` (`0,01`), adotamos uma taxa de queima rápida (*fast burn*) de **5x** o orçamento sobre janela curta `[2m]` para detecção rápida sem falso positivo no cenário `normal`:
  ```text
  limiar = error_budget * burn_rate = 0,01 * 5 = 0,05 (5% de falhas)
  ```
* A regra `FalhaEmCobrancas` em `prometheus/regras/cobrancas.yml` dispara quando a taxa de falha ultrapassa `0.05` por `for: 30s`.
