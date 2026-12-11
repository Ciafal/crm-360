// src/tests/metas-sop-cliente-a.test.ts
// Caso obrigatório do escopo P0 — Cliente Teste A:
//   meta 100t · realizado 60t → atingimento 60% · gap 40t
//   gap comercial 30t · cobertura potencial 20t (carteira prevista no mês)
// A validação roda contra a MESMA função usada em produção (calcularIndicadoresCliente).

import { describe, expect, it } from 'vitest'
import {
  calcularIndicadoresCliente,
  calcularStatusMeta,
  METAS_SOP_STATUS_INFO,
  type MetasSopClienteInput,
  type MetasSopIndicadores,
  type MetasSopStatus,
} from '@/services/metas_sop_calc'
import {
  CARTEIRA_CLIENTE_A,
  METAS_SOP_FIXTURE,
  montarFixtureMetasSopA,
  SNAPSHOT_CLIENTE_A,
} from '@/services/metas_sop_fixture'

function indicadoresClienteA(): MetasSopIndicadores {
  return calcularIndicadoresCliente(SNAPSHOT_CLIENTE_A as MetasSopClienteInput)
}

describe('Metas S&OP — caso Cliente Teste A (escopo P0)', () => {
  it('calcula atingimento 60%, gap 40t, cobertura potencial 20t e gap comercial 30t', () => {
    const ind = indicadoresClienteA()

    expect(ind.meta).toBe(100)
    expect(ind.realizado).toBe(60)
    expect(ind.atingimentoPercent).toBe(60)
    expect(ind.gapParaMeta).toBe(40)
    expect(ind.coberturaPotencial).toBe(80) // 60 realizado + 20 carteira prevista no mês
    expect(ind.coberturaPercent).toBe(80)
    expect(ind.gapComercial).toBe(30)
    expect(ind.carteiraSaldo).toBe(20)
    expect(ind.carteiraPrevistaPeriodo).toBe(20)
  })

  it('status mensal: meta 100 x realizado 60 com 20t previstos no mês → ação comercial', () => {
    const ind = indicadoresClienteA()
    const status: MetasSopStatus = calcularStatusMeta(ind, {
      periodoEmCurso: false,
      temDadoRealizado: true,
      temMeta: true,
    })
    // Mês fechado: cob 80% ≥ 70% → ATENCAO; com carteira prevista ≥ 60% mas < 95%.
    expect(status).toBe('ATENCAO')
    expect(METAS_SOP_STATUS_INFO[status].tone).toBe('amber')
  })

  it('gap para meta nunca fica negativo quando realizado supera a meta', () => {
    const ind = calcularIndicadoresCliente({
      ...SNAPSHOT_CLIENTE_A,
      realizado: 120,
      carteira: [],
    } as MetasSopClienteInput)
    expect(ind.gapParaMeta).toBe(0)
    expect(ind.gapComercial).toBe(0)
    expect(ind.atingimentoPercent).toBe(120)
    expect(ind.coberturaPercent).toBe(120)
  })

  it('cliente sem meta → null em todas as grandezas percentuais (nunca NaN/Infinity)', () => {
    const ind = calcularIndicadoresCliente({
      ...SNAPSHOT_CLIENTE_A,
      meta: null,
      realizado: 60,
      carteira: [],
    } as MetasSopClienteInput)
    expect(ind.atingimentoPercent).toBeNull()
    expect(ind.coberturaPercent).toBeNull()
    expect(ind.gapParaMeta).toBeNull()
    expect(ind.gapComercial).toBeNull()
  })

  it('pedido parcialmente faturado entra só com o saldo restante (não duplica)', () => {
    const ind = calcularIndicadoresCliente({
      ...SNAPSHOT_CLIENTE_A,
      carteira: [
        {
          ...CARTEIRA_CLIENTE_A[0],
          saldo: 20,
          parcialmenteFaturado: true,
        },
      ],
    } as MetasSopClienteInput)
    // Saldo de 20t é o RESTANTE não faturado — cobertura potencial = 60 + 20 = 80.
    expect(ind.coberturaPotencial).toBe(80)
  })

  it('fixture injetável no painel: linha mensal e anual coerentes com o caso', () => {
    const res = montarFixtureMetasSopA()
    expect(res.mensal).toHaveLength(1)
    expect(res.anual).toHaveLength(1)

    const row = res.mensal[0]
    expect(row.atingimentoPercent).toBe(60)
    expect(row.gapParaMeta).toBe(40)
    expect(row.gapComercial).toBe(30)
    expect(row.status).toBe('ATENCAO')

    const linha = res.anual[0]
    expect(linha.metaAnual).toBe(100)
    expect(linha.realizadoAcumulado).toBe(60)
    expect(linha.atingimentoAcumuladoPercent).toBe(60)
    expect(linha.gapAnualParaMeta).toBe(40)
    expect(linha.gapComercialAnual).toBe(30)
  })

  it('carteira com previsão fora do mês não entra na cobertura potencial do período', () => {
    const ind = calcularIndicadoresCliente({
      ...SNAPSHOT_CLIENTE_A,
      carteira: [{ ...CARTEIRA_CLIENTE_A[0], mesPrevisaoFaturamento: METAS_SOP_FIXTURE.mes + 1 }],
    } as MetasSopClienteInput)
    expect(ind.coberturaPotencial).toBe(60)
    expect(ind.carteiraPrevistaFutura).toBe(20)
    expect(ind.gapComercial).toBe(40)
  })
})
