// src/services/metas_sop_fixture.ts
// Caso de teste funcional (dado de homologação) — Cliente Teste A:
// meta mensal 100 t, faturamento 60 t, saldo de carteira 30 t sendo
// 20 t com previsão de faturamento no mês e 10 t no próximo mês
// (8 t atrasadas já incluídas nas 30 t — não somadas de novo).
// Valida os números exigidos: atingimento 60%, gap 40 t, cobertura potencial
// 80 t (80%), gap comercial 20 t.

import type { MetasSopAnoLinha, MetasSopClienteRow } from './metas_sop_service'
import {
  calcularIndicadoresCliente,
  calcularStatusMeta,
  type MetasSopCarteiraPedido,
  type MetasSopClienteInput,
} from './metas_sop_calc'

export const CLIENTE_TESTE_A_ID = 'homol-cliente-a'

/** Carteira da fixture: 30 t de saldo não faturado (8 t atrasadas já dentro das 30 t). */
export const FIXTURE_CARTEIRA_A: MetasSopCarteiraPedido[] = [
  {
    pedidoNumero: 'P-A-001',
    saldo: 8,
    mesPrevisaoFaturamento: 1,
    atrasado: true,
    parcialmenteFaturado: false,
  },
  {
    pedidoNumero: 'P-A-002',
    saldo: 12,
    mesPrevisaoFaturamento: 1,
    atrasado: false,
    parcialmenteFaturado: false,
  },
  {
    pedidoNumero: 'P-A-003',
    saldo: 10,
    mesPrevisaoFaturamento: 2,
    atrasado: false,
    parcialmenteFaturado: false,
  },
]

/** Entrada bruta da fixture (o formato que a fonte de dados entregaria). */
export const FIXTURE_CLIENTE_A: MetasSopClienteInput = {
  clienteId: CLIENTE_TESTE_A_ID,
  codigoSap: 'HOMOL-A',
  nomeCliente: 'Cliente Teste A (Homologação)',
  representanteNome: 'Representante Homologação',
  vendedorId: 'homol-rep',
  meta: 100,
  realizado: 60,
  carteira: FIXTURE_CARTEIRA_A,
  diasUteisTotais: null,
  diasUteisTranscorridos: null,
  mesReferencia: 1,
}

/** Resultado calculado da fixture, pela MESMA camada usada pela aba. */
export function calcularFixtureClienteA(): {
  mensal: MetasSopClienteRow[]
  anual: MetasSopAnoLinha[]
} {
  const indicadores = calcularIndicadoresCliente(FIXTURE_CLIENTE_A)
  const status = calcularStatusMeta(indicadores, {
    periodoEmCurso: false,
    temDadoRealizado: true,
    temMeta: true,
  })
  const statusInfo = { label: status, tone: 'blue' as const }

  const mensal: MetasSopClienteRow = {
    ...FIXTURE_CLIENTE_A,
    ...indicadores,
    unidade: 't',
    fonteRealizadoDisponivel: true,
    fonteCarteiraDisponivel: true,
    ano: new Date().getFullYear(),
    classificacao: null,
    status,
    statusLabel: statusInfo.label,
    statusTone: statusInfo.tone,
  }

  const anual: MetasSopAnoLinha = {
    clienteId: CLIENTE_TESTE_A_ID,
    codigoSap: FIXTURE_CLIENTE_A.codigoSap,
    nomeCliente: FIXTURE_CLIENTE_A.nomeCliente,
    representanteNome: FIXTURE_CLIENTE_A.representanteNome,
    vendedorId: FIXTURE_CLIENTE_A.vendedorId,
    unidade: 't',
    fonteRealizadoDisponivel: true,
    fonteCarteiraDisponivel: true,
    metaMensal: Array.from({ length: 12 }, (_, i) => (i === 0 ? 100 : null)),
    realizadoMensal: Array.from({ length: 12 }, (_, i) => (i === 0 ? 60 : null)),
    carteiraPrevistaMensal: Array.from({ length: 12 }, (_, i) => (i === 0 ? 20 : null)),
    metaAnual: 100,
    realizadoAcumulado: 60,
    atingimentoAcumuladoPercent: 60,
    gapAnualParaMeta: 40,
    gapComercialAnual: 20,
    projecaoAnual: 80,
    status,
    statusLabel: statusInfo.label,
    statusTone: statusInfo.tone,
    ano: new Date().getFullYear(),
  }

  return { mensal: [mensal], anual: [anual] }
}

export const FIXTURE_ESPERADO = {
  atingimentoPercent: 60,
  gapParaMeta: 40,
  coberturaPotencial: 80,
  coberturaPercent: 80,
  gapComercial: 20,
} as const
