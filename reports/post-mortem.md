# Post-Mortem: Pedidos confirmados sem cobrança efetivada

## Resumo

Durante o fechamento mensal, o financeiro identificou divergência entre pedidos exibidos como `confirmado` e valores efetivamente cobrados. A investigação com logs correlacionados, traces distribuídos e métricas de negócio mostrou que o worker marcava o pedido como confirmado mesmo quando o processador de pagamento lançava exceção.

## Impacto

* **Pedidos afetados:** substitua pela contagem exata obtida no log (`docker compose logs worker | grep '"level":"error"' | wc -l`) ou estimada no Prometheus (`sum(increase(cobrancas_processadas_total{resultado="falha"}[10m]))`). Nota: `increase()` do Prometheus é uma estimativa por extrapolação e pode divergir em alguns pedidos da contagem exata em log/banco.
* **Valor envolvido:** as métricas de negócio (`cobrancas_processadas_total`) respondem à **quantidade** de cobranças com falha, mas não carregam valor monetário (evitando cardinalidade/dados sensíveis); o valor exato em R$ precisa ser somado no banco cruzando os `pedido_id` das linhas de erro com os itens do pedido.

## Detecção

* **Hoje:** descoberto manualmente pelo financeiro no fechamento do mês (dias/semanas após a ocorrência).
* **Com o alerta `FalhaEmCobrancas`:** detectado automaticamente em menos de 5 minutos após o início do `cenario-a` (janela `[2m]` + `for: 30s` + agrupamento do Alertmanager).
* **Significado:** reduz o tempo médio de detecção (MTTD) de dias para minutos, antes que centenas de pedidos sejam confirmados sem cobrança.

## Causa raiz

No processamento assíncrono da fila de pedidos no `worker`, o bloco que chama o processador de pagamento captura a exceção (ou segue em frente após falha) sem abortar a transição de status do pedido para `confirmado`. *(Cole aqui o trecho exato do arquivo e função do repositório base ao reproduzir o incidente.)*

## Evidências

* **Trace ID (Jaeger):** `<substitua pelo trace_id real observado no Jaeger>` — contém os spans `pedido.criar` (`api`) e `pedido.processar` (`worker`) com status de erro.
* **Query PromQL:**
  ```promql
  (sum(rate(cobrancas_processadas_total{resultado="falha"}[2m])) / clamp_min(sum(rate(cobrancas_processadas_total[2m])), 1e-9)) * 100
  ```
* **Comando de busca no log:**
  ```bash
  docker compose logs api worker | grep "<trace_id>"
  ```

## Lições aprendidas

* **O que correu bem:** a correlação de log com trace e a propagação W3C Trace Context pela fila permitiram isolar o caminho completo de um pedido em segundos.
* **O que correu mal:** a ausência de métricas de negócio (`cobrancas_processadas_total`) e de alertas baseados em SLO escondeu o problema atrás de respostas HTTP `202` saudáveis.
* **Onde tivemos sorte:** o volume de erro apareceu claramente no `cenario-a` e o log manteve o `pedido_id` para conciliação financeira.

## Itens de ação

| Ação | Tipo | Prioridade |
| --- | --- | --- |
| Impedir transição para `confirmado` quando o processador de pagamento falhar (mantendo pendente/reprocessável) | evitar | Alta |
| Manter alerta `FalhaEmCobrancas` ativo e integrado ao canal de plantão | mitigar | Alta |
| Criar rotina diária de conciliação entre `pedidos_confirmados_total` e `cobrancas_processadas_total{resultado="aprovada"}` | mitigar | Média |

## Timeline

1. Queixa reportada pelo financeiro no fechamento do mês.
2. Correlação de `trace_id`/`span_id` adicionada aos logs de `api` e `worker`.
3. Correção de cardinalidade em `http_request_duration_seconds` e criação das métricas de negócio.
4. Implementação dos spans `pedido.criar` e `pedido.processar` e propagação de contexto pela fila Redis.
5. Provisionamento do dashboard `Pedidos` no Grafana e da regra `FalhaEmCobrancas` no Prometheus.
6. Reprodução controlada com `cenario-a` e disparo confirmado no `receptor-alertas`.
7. Redação deste post-mortem com evidências e itens de ação.
