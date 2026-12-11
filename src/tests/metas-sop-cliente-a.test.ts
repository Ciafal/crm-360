// Teste unitário do caso de homologação "Cliente Teste A" (aba Metas S&OP).
// Regras exigidas: meta 100t, realizado 60t, carteira 30t (20t previstas no mês,
// 10t no próximo mês, 8t atrasadas já contidas nas 30t) =>
// atingimento 60%, gap 40t, cobertura potencial 80t (80%), gap comercial 20t.

import { describe, it, expect } from 'vitest'
import { calcularIndicadoresCliente, calcularStatusMeta } from '@/services/metas_sop_calc'
import {
  FIXTURE_CLIENTE_A,
  FIXTURE_ESPERADO,
  calcularFixtureClienteA,
} from '@/services/metas_sop_fixture'

describe('Metas S&OP — caso de teste Cliente A (homologação)', () => {
  it('calcula atingimento, gaps e cobertura potencial conforme regra', () => {
    const r = calcularIndicadoresCliente(FIXTURE_CLIENTE_A)

    expect(r.atingimentoPercent).toBeCloseTo(FIXTURE_ESPERADO.atingimentoPercent, 6)
    expect(r.gapParaMeta).toBeCloseTo(FIXTURE_ESPERADO.gapParaMeta, 6)
    expect(r.coberturaPotencial).toBeCloseTo(FIXTURE_ESPERADO.coberturaPotencial, 6)
    expect(r.coberturaPercent).toBeCloseTo(FIXTURE_ESPERADO.coberturaPercent, 6)
    expect(r.gapComercial).toBeCloseTo(FIXTURE_ESPERADO.gapComercial, 6)
  })

  it('realizado + carteira prevista = 80 t, com 10 t futuras e 8 t atrasadas separadas', () => {
    const r = calcularIndicadoresCliente(FIXTURE_CLIENTE_A)
    expect(r.carteiraSaldo).toBeCloseTo(30, 6)
    expect(r.carteiraPrevistaPeriodo).toBeCloseTo(20, 6)
    expect(r.carteiraPrevistaFutura).toBeCloseTo(10, 6)
    expect(r.carteiraAtrasada).toBeCloseTo(8, 6)
  })

  it('pedido em carteira nunca entra no faturamento realizado (grandezas separadas)', () => {
    const r = calcularIndicadoresCliente({
      ...FIXTURE_CLIENTE_A,
      realizado: 60,
      carteira: FIXTURE_CLIENTE_A.carteira.map((p) => ({
        ...p,
        mesPrevisaoFaturamento: 1,
      })),
    })
    // mesmo com 30t previstas no mês, realizado segue 60t
    expect(r.realizado).toBe(60)
    expect(r.coberturaPotencial).toBeCloseTo(90, 6)
  })

  it('metas zeradas e clientes sem meta não produzem NaN ou infinito', () => {
    const semMeta = calcularIndicadoresCliente({
      ...FIXTURE_CLIENTE_A,
      meta: 0,
      diasUteisTotais: 20,
      diasUteisTranscorridos: 5,
    })
    expect(Number.isFinite(semMeta.atingimentoPercent ?? 1)).toBe(true)
    expect(semMeta.atingimentoPercent).toBeNull()
    expect(semMeta.gapParaMeta).toBeNull()

    const tudoZero = calcularIndicadoresCliente({
      ...FIXTURE_CLIENTE_A,
      meta: 0,
      realizado: 0,
      carteira: [],
      diasUteisTotais: 20,
      diasUteisTranscorridos: 5,
    })
    expect(Number.isFinite(tudoZero.atingimentoPercent ?? 1)).toBe(true)
    expect(Number.isFinite(tudoZero.gapParaMeta ?? 0)).toBe(true)
    expect(tudoZero.coberturaPotencial).toBe(0)
  })

  it('status considera o andamento do mês (rateio por dias úteis), não só o % realizado', () => {
    const ctx = { periodoEmCurso: true, temDadoRealizado: true, temMeta: true }

    // Dia 10 de 20 dias úteis, realizado 60 de meta 100 => dentro do esperado (em linha)
    const emLinha = calcularStatusMeta(
      calcularIndicadoresCliente({
        ...FIXTURE_CLIENTE_A,
        diasUteisTotais: 20,
        diasUteisTranscorridos: 10,
      }),
      ctx,
    )
    expect(emLinha).toBe('EM_LINHA')

    // Dia 18 de 20 dias úteis com os mesmos 60% => necessita ação comercial
    const acao = calcularStatusMeta(
      calcularIndicadoresCliente({
        ...FIXTURE_CLIENTE_A,
        diasUteisTotais: 20,
        diasUteisTranscorridos: 18,
      }),
      ctx,
    )
    expect(acao).toBe('NECESSITA_ACAO_COMERCIAL')
  })

  it('fixture montada para a UI reproduz os números do cenário de homologação', () => {
    const { mensal, anual } = calcularFixtureClienteA()
    expect(mensal).toHaveLength(1)
    expect(mensal[0].atingimentoPercent).toBeCloseTo(60, 6)
    expect(mensal[0].gapParaMeta).toBeCloseTo(40, 6)
    expect(mensal[0].coberturaPercent).toBeCloseTo(80, 6)
    expect(mensal[0].gapComercial).toBeCloseTo(20, 6)
    expect(anual).toHaveLength(1)
    expect(anual[0].metaAnual).toBe(100)
    expect(anual[0].realizadoAcumulado).toBe(60)
    expect(anual[0].gapComercialAnual).toBeCloseTo(20, 6)
    expect(anual[0].projecaoAnual).toBeCloseTo(80, 6)
  })
})
