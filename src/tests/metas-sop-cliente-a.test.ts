// Teste unitário do caso de homologação "Cliente Teste A" (aba Metas S&OP).
// Regras exigidas: meta 100t, realizado 60t, carteira 30t (20t previstas no mês,
// 10t no próximo mês, 8t atrasadas já contidas nas 30t) =>
// atingimento 60%, gap 40t, cobertura potencial 80t (80%), gap comercial 20t.

import { describe, it, expect } from 'vitest'
import { calcularIndicadores, calcularProjecao } from '@/services/metas_sop_calc'
import { FIXTURE_CLIENTE_A, FIXTURE_ESPERADO } from '@/services/metas_sop_fixture'

describe('Metas S&OP — caso de teste Cliente A (homologação)', () => {
  it('calcula atingimento, gaps e cobertura potencial conforme regra', () => {
    const r = calcularIndicadores(FIXTURE_CLIENTE_A, {
      diasUteisTranscorridos: 0,
      diasUteisTotal: 0,
      modoAtingimento: 'meta_cheia',
    })

    expect(r.atingimentoPercent).toBeCloseTo(FIXTURE_ESPERADO.atingimentoPercent, 6)
    expect(r.gapParaMeta).toBeCloseTo(FIXTURE_ESPERADO.gapParaMeta, 6)
    expect(r.coberturaPotencial).toBeCloseTo(FIXTURE_ESPERADO.coberturaPotencial, 6)
    expect(r.coberturaPercent).toBeCloseTo(FIXTURE_ESPERADO.coberturaPercent, 6)
    expect(r.gapComercial).toBeCloseTo(FIXTURE_ESPERADO.gapComercial, 6)
  })

  it('pedido em carteira nunca entra no faturamento realizado (grandezas separadas)', () => {
    const r = calcularIndicadores(
      { ...FIXTURE_CLIENTE_A, realizado: 60, carteiraSaldo: 30, carteiraPrevistaPeriodo: 30 },
      { diasUteisTranscorridos: 0, diasUteisTotal: 0, modoAtingimento: 'meta_cheia' },
    )
    // mesmo com 30t previstas, realizado segue 60t
    expect(r.realizado).toBe(60)
    expect(r.coberturaPotencial).toBeCloseTo(90, 6)
  })

  it('projecção = realizado + carteira prevista do período', () => {
    expect(calcularProjecao(60, 20, 10, 'mensal')).toBeCloseTo(80, 6)
  })

  it('metas zeradas e clientes sem meta não produzem NaN ou infinito', () => {
    const semMeta = calcularIndicadores(
      { ...FIXTURE_CLIENTE_A, meta: 0 },
      { diasUteisTranscorridos: 5, diasUteisTotal: 20, modoAtingimento: 'rateio' },
    )
    expect(Number.isFinite(semMeta.atingimentoPercent ?? 1)).toBe(true)
    expect(semMeta.atingimentoPercent).toBeNull()
    expect(semMeta.status).toBe('sem_meta')

    const tudoZero = calcularIndicadores(
      { ...FIXTURE_CLIENTE_A, meta: 0, realizado: 0, carteiraSaldo: 0, carteiraPrevistaPeriodo: 0 },
      { diasUteisTranscorridos: 5, diasUteisTotal: 20, modoAtingimento: 'rateio' },
    )
    expect(Number.isFinite(tudoZero.atingimentoPercent ?? 1)).toBe(true)
    expect(Number.isFinite(tudoZero.gapParaMeta ?? 0)).toBe(true)
  })

  it('status considera o andamento do mês (rateio por dias úteis), não só o % realizado', () => {
    // Dia 10 de 20 dias úteis, realizado 60 de meta 100 => dentro do esperado (em_linha)
    const emLinha = calcularIndicadores(FIXTURE_CLIENTE_A, {
      diasUteisTranscorridos: 10,
      diasUteisTotal: 20,
      modoAtingimento: 'rateio',
    })
    expect(emLinha.status).toBe('em_linha')

    // Dia 18 de 20 dias úteis com os mesmos 60% => necessita ação comercial
    const acao = calcularIndicadores(FIXTURE_CLIENTE_A, {
      diasUteisTranscorridos: 18,
      diasUteisTotal: 20,
      modoAtingimento: 'rateio',
    })
    expect(acao.status).toBe('necessita_acao_comercial')
  })
})
