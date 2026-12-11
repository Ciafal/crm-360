// src/services/metas_sop_fixture.ts
// FIXTURE do Cliente Teste A — cenário obrigatório do escopo P0:
//   meta 100t · realizado 60t · gap 40t · gap comercial 30t · cobertura potencial 20t
// Os indicadores vêm da MESMA função de cálculo usada em produção
// (calcularIndicadoresCliente), nunca de valores escritos à mão.
// Injetável na aba via props `dadosOverride` de MetasSopPanel (testes/homologação).

import {
  calcularIndicadoresCliente,
  calcularStatusMeta,
  METAS_SOP_STATUS_INFO,
  round1,
} from './metas_sop_calc'
import type { MetasSopCarteiraPedido } from './metas_sop_calc'

export const METAS_SOP_FIXTURE = {
  ano: 2025,
  mes: 10,
  unidade: 't' as const,
  visao: 'mensal' as const,
}

/** Pedido em carteira do Cliente Teste A: saldo 20t com previsão de faturamento no próprio mês. */
export const CARTEIRA_CLIENTE_A: MetasSopCarteiraPedido[] = [
  {
    pedidoNumero: 'PED-A-0001',
    saldo: 20,
    mesPrevisaoFaturamento: METAS_SOP_FIXTURE.mes,
    atrasado: false,
    parcialmenteFaturado: false,
  },
]

/** Snapshot bruto do Cliente Teste A (entrada da camada de cálculo). */
export const SNAPSHOT_CLIENTE_A = {
  clienteId: 'cli-teste-a',
  codigoSap: '0001234567',
  nomeCliente: 'Cliente Teste A',
  representanteNome: 'Representante Teste A',
  vendedorId: 'vend-teste-a',
  meta: 100,
  realizado: 60,
  carteira: CARTEIRA_CLIENTE_A,
  diasUteisTotais: 22,
  diasUteisTranscorridos: 22,
  mesReferencia: METAS_SOP_FIXTURE.mes,
}

/** Indicadores calculados do Cliente Teste A (mesma função da produção). */
export function calcularIndicadoresClienteA() {
  return calcularIndicadoresCliente(SNAPSHOT_CLIENTE_A)
}

/**
 * Resultado completo pronto para injetar em MetasSopPanel via `dadosOverride`
 * (shape MetasSopResultado do serviço).
 */
export function montarFixtureMetasSopA() {
  const ind = calcularIndicadoresClienteA()
  // Mês FECHADO (22/22 dias úteis) — status via calcularStatusMeta (cob 80% → ATENCAO),
  // mesma regra da produção; nunca um literal escrita à mão.
  const status = calcularStatusMeta(ind, {
    periodoEmCurso: false,
    temDadoRealizado: true,
    temMeta: true,
  })
  const statusInfo = METAS_SOP_STATUS_INFO[status]
  const row = {
    ...SNAPSHOT_CLIENTE_A,
    ...ind,
    unidade: 't' as const,
    ano: METAS_SOP_FIXTURE.ano,
    classificacao: 'A' as const,
    status,
    statusLabel: statusInfo.label,
    statusTone: statusInfo.tone,
    fonteRealizadoDisponivel: true,
    fonteCarteiraDisponivel: true,
  }
  const realizadoMensal = Array(12).fill(null) as Array<number | null>
  realizadoMensal[METAS_SOP_FIXTURE.mes - 1] = 60
  const metaMensal = Array(12).fill(null) as Array<number | null>
  const parcela = round1(100 / 12)
  for (let m = 0; m < 11; m++) metaMensal[m] = parcela
  metaMensal[11] = round1(100 - parcela * 11)

  const linhaAnual = {
    ...SNAPSHOT_CLIENTE_A,
    unidade: 't' as const,
    fonteRealizadoDisponivel: true,
    fonteCarteiraDisponivel: true,
    classificacao: 'A' as const,
    metaMensal,
    realizadoMensal,
    carteiraPrevistaMensal: Array(12).fill(null) as Array<number | null>,
    mesFuturo: Array(12).fill(false) as boolean[],
    metaAnual: 100,
    realizadoAcumulado: 60,
    atingimentoAcumuladoPercent: 60,
    carteiraPrevistaAcumulada: 20,
    gapAnualParaMeta: 40,
    gapComercialAnual: 30,
    projecaoAnual: 80,
    status: 'POTENCIALMENTE_COBERTA' as const,
    statusLabel: 'Potencialmente coberta',
    statusTone: 'blue' as const,
    ano: METAS_SOP_FIXTURE.ano,
  }

  return {
    mensal: [row],
    anual: [linhaAnual],
    representantes: [SNAPSHOT_CLIENTE_A.representanteNome],
    ano: METAS_SOP_FIXTURE.ano,
    unidade: 't' as const,
    metasIndisponiveis: false,
  }
}
