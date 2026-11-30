// src/services/sop2027_cenarios.ts
// Motor determinístico de cenários de meta 2027 — S&OP CIAFAL.
// Fórmula (componente a componente):
//   Meta = Volume-base normalizado + Crescimento orgânico + Ganho de participação
//        + Expansão de mix + Recuperação − Perdas
// Fonte de verdade de tipos: src/types/sop2027.ts. Nenhum dado é inventado:
// cliente sem histórico real 2023–2026 ⇒ cenários zerados com memória explicativa.

import type {
  Sop2027Config,
  SopBaseHistorica,
  SopPotencial,
  SopClassificacao,
  SopMemoriaCenarios,
  SopMemoriaCalculoStep,
} from '@/types/sop2027'

/** Cenários de meta: valores + memória de cálculo por cenário. */
export interface CenariosMetaResult {
  conservador: { meta: number; memoria: SopMemoriaCalculoStep[] }
  realista: { meta: number; memoria: SopMemoriaCalculoStep[] }
  otimista: { meta: number; memoria: SopMemoriaCalculoStep[] }
}

/**
 * Volume-base = média ponderada dos realizados 2023–2026 com os pesos da config.
 * Anos sem dado real são normalizados: recebem o último realizado conhecido
 * (ou o primeiro disponível, se o furo for no início) — nunca zero nem inventado.
 */
export function calcularVolumeBase(
  base: Pick<SopBaseHistorica, 'volumesAnuais'>,
  config: Pick<Sop2027Config, 'pesosAnuais'>,
): number {
  const anos = [2023, 2024, 2025, 2026] as const
  const pesos = [
    config.pesosAnuais.y2023,
    config.pesosAnuais.y2024,
    config.pesosAnuais.y2025,
    config.pesosAnuais.y2026,
  ]
  const somaPesos = pesos.reduce((s, p) => s + p, 0)
  if (somaPesos <= 0) return 0

  const brutos = anos.map(
    (a) => base.volumesAnuais[`y${a}` as keyof SopBaseHistorica['volumesAnuais']],
  )
  const primeiroReal = brutos.find((v) => v !== null && v > 0)
  if (primeiroReal == null) return 0

  let anterior: number = primeiroReal
  const valores = brutos.map((v) => {
    if (v !== null && v > 0) {
      anterior = v
      return v
    }
    return anterior
  })

  return anos.reduce((s, a, i) => s + valores[i] * (pesos[i] / somaPesos), 0)
}

/**
 * Motor de cenários da meta 2027 por cliente.
 * @param base        base histórica SAP (realizados 2023–2026)
 * @param potencial   potencial editado/inferido do cliente
 * @param config      parâmetros (pesos, fatores)
 * @param classificacao classificação atual do cliente (afeta mix/recuperação/perdas)
 */
export function calcularCenariosMeta(
  base: Pick<SopBaseHistorica, 'volumesAnuais' | 'total2026'>,
  potencial: Pick<
    SopPotencial,
    | 'potencialTotalTons'
    | 'participacaoAtualPercent'
    | 'participacaoPretendidaPercent'
    | 'potencialCapturavelTons'
  > | null,
  config: Sop2027Config,
  classificacao: SopClassificacao,
): CenariosMetaResult {
  const volumeBase = calcularVolumeBase(base, config)

  const step = (
    label: string,
    formula: string,
    valor: number,
    detalhe?: string,
  ): SopMemoriaCalculoStep => ({ label, formula, valor, unidade: 't', detalhe })

  const r2026 = base.volumesAnuais.y2026 ?? 0
  const r2025 = base.volumesAnuais.y2025 ?? 0

  // Sem histórico real ⇒ cenários zerados, com memória explicativa (sem dado fictício).
  if (volumeBase <= 0) {
    const zerado = [
      step(
        'Volume-base',
        'Σ realizado(ano) × peso(ano)',
        0,
        'Cliente sem histórico real de vendas 2023–2026 — cenários não calculados.',
      ),
      step('Meta 2027', 'Σ componentes', 0, 'Sem base SAP no período — meta não sugerida.'),
    ]
    return {
      conservador: { meta: 0, memoria: zerado },
      realista: { meta: 0, memoria: zerado },
      otimista: { meta: 0, memoria: zerado },
    }
  }

  // ── Componentes independentes de cenário ─────────────────────────────
  // Crescimento orgânico: tendência 2026/2025 ajustada pelo fator de config.
  const tendenciaOrg =
    r2025 > 0 && r2026 > 0 ? (r2026 / r2025 - 1) * 100 : (config.fatorCrescimentoOrganico - 1) * 100
  const crescimentoOrganico = volumeBase * (tendenciaOrg / 100)

  // Ganho de participação: potencial capturável × Δ share, com teto por config.
  const capturavel = potencial?.potencialCapturavelTons ?? 0
  const shareAtual = potencial?.participacaoAtualPercent ?? 0
  const shareAlvo = potencial?.participacaoPretendidaPercent ?? 0
  const dShare = Math.max(0, shareAlvo - shareAtual)
  const ganhoBase = capturavel > 0 ? Math.min(capturavel * 0.3, volumeBase * 0.08) : 0
  const ganhoParticipacaoShare = Math.min(ganhoBase, capturavel * (dShare / 100))

  // Expansão de mix — classes de retomada (Recuperação/Reativação)
  const fatorMix =
    classificacao === 'Recuperação' || classificacao === 'Reativação'
      ? config.fatorExpansaoMix - 1
      : 0
  const expansaoMix = volumeBase * fatorMix

  // Recuperação — classes de retomada: fechar o gap para o volume-base
  const recuperacao =
    classificacao === 'Recuperação' || classificacao === 'Reativação'
      ? Math.max(0, volumeBase - (base.total2026 ?? 0))
      : 0

  // Perdas previstas — classificação Risco
  const perdas = classificacao === 'Risco' ? volumeBase * (1 - config.fatorPerdasPrevistas) : 0

  // Intensidade por cenário (conservador aplica menos ganhos, otimista aplica mais)
  const INTENSIDADE = { conservador: 0.5, realista: 1, otimista: 1.5 } as const

  const montar = (cenario: 'conservador' | 'realista' | 'otimista') => {
    const k = INTENSIDADE[cenario]
    const ganho = Math.min(ganhoParticipacaoShare * k, capturavel)
    const mix = expansaoMix * k
    const rec = recuperacao * Math.min(1, k)
    const perda = perdas === 0 ? 0 : perdas * (2 - Math.min(1, k))

    const total = Math.max(0, volumeBase + crescimentoOrganico + ganho + mix + rec - perda)

    const memoria: SopMemoriaCalculoStep[] = [
      step(
        'Volume-base',
        'Σ realizado(ano) × peso(ano) — furos preenchidos com último realizado',
        r2(volumeBase),
        `Pesos ${config.pesosAnuais.y2023 * 100}/${config.pesosAnuais.y2024 * 100}/${config.pesosAnuais.y2025 * 100}/${config.pesosAnuais.y2026 * 100}% (2023→2026).`,
      ),
      step(
        'Crescimento orgânico',
        'Volume-base × tendência observada (2026/2025 − 1)',
        r2(crescimentoOrganico),
        r2025 > 0 && r2026 > 0
          ? `Tendência observada: ${tendenciaOrg.toFixed(1)}% (2026 vs 2025).`
          : `Sem base 2025/2026 completa — usa fator de config (${((config.fatorCrescimentoOrganico - 1) * 100).toFixed(0)}%).`,
      ),
      step(
        'Ganho de participação',
        'min(30% do capturável; 8% do volume-base) × Δ share × intensidade do cenário',
        r2(ganho),
        capturavel > 0
          ? `Capturável ${r2(capturavel)} t · share ${shareAtual}% → alvo ${shareAlvo}% · intensidade ${k}×.`
          : 'Sem potencial capturável informado — componente zero.',
      ),
      step(
        'Expansão de mix',
        'Volume-base × fator de expansão (classes Recuperação/Reativação)',
        r2(mix),
        fatorMix
          ? `Uplift de mix ${fatorMix * 100}% × intensidade ${k}×.`
          : 'Não aplicável à classificação ' + classificacao + '.',
      ),
      step(
        'Recuperação',
        'max(0; volume-base − total 2026) × fator do cenário',
        r2(rec),
        rec
          ? `Gap para o volume-base: ${r2(recuperacao)} t · fator ${Math.min(1, k)}.`
          : 'Não aplicável à classificação ' + classificacao + '.',
      ),
      step(
        'Perdas previstas',
        '− Volume-base × (1 − fator de perdas) quando classificação Risco',
        -r2(perda),
        perda
          ? `Classificação Risco — desconto ${(2 - Math.min(1, k)) * 100}% no cenário.`
          : 'Não aplicável à classificação ' + classificacao + '.',
      ),
      step('Meta 2027 (' + cenario + ')', 'Σ componentes', r2(total)),
    ]

    return { meta: r2(total), memoria }
  }

  return {
    conservador: montar('conservador'),
    realista: montar('realista'),
    otimista: montar('otimista'),
  }
}

function r2(v: number): number {
  return Math.round(v * 100) / 100
}
