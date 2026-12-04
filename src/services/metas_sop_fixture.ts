// src/services/metas_sop_fixture.ts
// Caso de teste funcional (dado de homologação) — Cliente Teste A:
// meta mensal 100 t, faturamento 60 t, saldo de carteira 30 t sendo
// 20 t com previsão de faturamento no mês e 10 t no próximo mês
// (8 t atrasadas já incluídas nas 30 t — não somadas de novo).
// Valida os números exigidos: atingimento 60%, gap 40 t, cobertura potencial
// 80 t (80%), gap comercial 20 t.

import type { MetasSopAnoLinha, MetasSopClienteRow, MetasSopResultado } from './metas_sop_service'
import { calcularIndicadores, type AtingimentoInput } from './metas_sop_calc'

export const CLIENTE_TESTE_A_ID = 'homol-cliente-a'

/** Entrada bruta da fixture (o formato que a fonte de dados entregaria). */
export const FIXTURE_CLIENTE_A: AtingimentoInput = {
  clienteId: CLIENTE_TESTE_A_ID,
  codigoSap: 'HOMOL-A',
  nomeCliente: 'Cliente Teste A (Homologação)',
  representanteNome: 'Representante Homologação',
  meta: 100,
  realizado: 60,
  carteiraSaldo: 30,
  carteiraPrevistaPeriodo: 20,
}

/** Resultado calculado da fixture, pela MESMA camada usada pela aba. */
export function calcularFixtureClienteA(unidade: 't' | 'brl' = 't'): {
  mensal: MetasSopClienteRow[]
  anual: MetasSopAnoLinha[]
} {
  const indicadores = calcularIndicadores(FIXTURE_CLIENTE_A, {
    diasUteisTranscorridos: 0,
    diasUteisTotal: 0,
    modoAtingimento: 'meta_cheia',
  })
  const mensal: MetasSopClienteRow = {
    ...FIXTURE_CLIENTE_A,
    ...indicadores,
    metaEsperadaAteHoje: null,
    diasUteisTranscorridos: null,
    diasUteisTotal: null,
  }
  const anual: MetasSopAnoLinha = {
    clienteId: CLIENTE_TESTE_A_ID,
    codigoSap: FIXTURE_CLIENTE_A.codigoSap,
    nomeCliente: FIXTURE_CLIENTE_A.nomeCliente,
    representanteNome: FIXTURE_CLIENTE_A.representanteNome,
    meses: Array.from({ length: 12 }, (_, i) => ({
      meta: i === 0 ? 100 : null,
      realizado: i === 0 ? 60 : null,
      carteiraPrevista: i === 0 ? 20 : null,
      futuro: false,
    })),
    totalAno: {
      meta: 100,
      realizado: 60,
      atingimentoPercent: 60,
      carteiraAcumulada: 30,
      carteiraPrevistaAcumulada: 20,
      gapParaMeta: 40,
      gapComercialAnual: 20,
      projecaoFimAno: 80,
      status: indicadores.status,
    },
  }
  void unidade
  return { mensal: [mensal], anual: [anual] }
}

export const FIXTURE_ESPERADO = {
  atingimentoPercent: 60,
  gapParaMeta: 40,
  coberturaPotencial: 80,
  coberturaPercent: 80,
  gapComercial: 20,
} as const
