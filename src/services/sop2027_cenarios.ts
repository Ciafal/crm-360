// src/services/sop2027_cenarios.ts
// Motor determinístico de CENÁRIOS do S&OP | Planejamento Comercial 2027.
// Conservador = só componentes de alta confiança (base + orgânico − perdas).
// Realista     = fórmula completa (base + orgânico + share + mix + recuperação − perdas).
// Otimista     = share pretendido total + reativação total (maior histórico anual).
// Regra anti-dupla-contagem: ganho de share é limitado ao espaço ainda não
// contabilizado pela recuperação (capturável − recuperação), nunca sobreposto.

import { mockNFsCliente, mockProdutosCliente } from '@/data/mockCommercialData'
import type {
  Sop2027Config,
  SopBaseHistorica,
  SopPotencial,
  SopClassificacao,
  SopMemoriaCalculoStep,
} from '@/types/sop2027'

export type SopCenarioId = 'conservador' | 'realista' | 'otimista'

export interface SopCenarioResultado {
  meta: number
  memoria: SopMemoriaCalculoStep[]
}

export interface SopOutlierMensal {
  periodo: string // MM/yyyy
  volumeTons: number
  mediaMensalTons: number
  ratio: number
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function sum(arr: number[]): number {
  return arr.reduce((a, b) => a + b, 0)
}

function mediaPonderada(
  serie: { ano: number; volume: number | null }[],
  pesos: Sop2027Config['pesosAnuais'],
): number | null {
  let num = 0
  let den = 0
  for (const s of serie) {
    const peso = pesos[`y${s.ano}` as keyof Sop2027Config['pesosAnuais']]
    if (s.volume !== null && s.volume > 0 && peso > 0) {
      num += s.volume * peso
      den += peso
    }
  }
  return den > 0 ? round2(num / den) : null
}

function tendenciaLinear(serie: { ano: number; volume: number | null }[]): number | null {
  const pts = serie.filter((s) => s.volume !== null) as { ano: number; volume: number }[]
  if (pts.length < 2) return null
  const n = pts.length
  const xBar = sum(pts.map((p) => p.ano)) / n
  const yBar = sum(pts.map((p) => p.volume)) / n
  const cov = sum(pts.map((p) => (p.ano - xBar) * (p.volume - yBar)))
  const varX = sum(pts.map((p) => (p.ano - xBar) ** 2))
  if (varX === 0) return null
  return round2(yBar + (cov / varX) * (2026 - xBar))
}

/** Volume-base normalizado (mesma regra do cálculo realista: ponderado × tendência). */
export function volumeBaseNormalizado(
  base: SopBaseHistorica,
  config: Sop2027Config,
): { valor: number; metodo: 'ponderado' | 'tendencia'; detalhe: string } {
  const serie = [2023, 2024, 2025, 2026].map((ano) => ({
    ano,
    volume: base.volumesAnuais[`y${ano}` as keyof SopBaseHistorica['volumesAnuais']],
  }))
  const ponderada = mediaPonderada(serie, config.pesosAnuais)
  const tend = tendenciaLinear(serie)
  const anosComDado = serie.filter((s) => s.volume !== null && s.volume > 0).length
  const coefVariacao =
    ponderada && ponderada > 0 && anosComDado >= 2
      ? Math.sqrt(
          sum(
            serie
              .filter((s) => s.volume !== null && s.volume > 0)
              .map((s) => (s.volume! - ponderada) ** 2),
          ) / anosComDado,
        ) / ponderada
      : null
  const usaTendencia = coefVariacao !== null && coefVariacao < 0.25 && tend !== null && tend > 0
  const valor = usaTendencia ? tend! : (ponderada ?? 0)
  const detalhe = usaTendencia
    ? `Tendência linear 2023-2026 (coef. variação ${round2((coefVariacao ?? 0) * 100)}% < 25%)`
    : serie
        .filter((s) => s.volume !== null && s.volume > 0)
        .map(
          (s) =>
            `${s.ano}: ${round2(s.volume!)} t × ${config.pesosAnuais[`y${s.ano}` as keyof typeof config.pesosAnuais] * 100}%`,
        )
        .join(' · ') || 'Sem histórico SAP no período'
  return { valor: round2(valor), metodo: usaTendencia ? 'tendencia' : 'ponderado', detalhe }
}

export function calcularCenariosMeta(
  base: SopBaseHistorica,
  potencial: SopPotencial,
  config: Sop2027Config,
  classificacao: SopClassificacao,
): Record<SopCenarioId, SopCenarioResultado> {
  const serie = [2023, 2024, 2025, 2026].map((ano) => ({
    ano,
    volume: base.volumesAnuais[`y${ano}` as keyof SopBaseHistorica['volumesAnuais']],
  }))
  const vb = volumeBaseNormalizado(base, config)
  const volumeBase = vb.valor
  const total2026 = base.total2026 ?? 0
  const capturavel = potencial.potencialCapturavelTons ?? 0
  const maiorHistorico = Math.max(0, ...serie.map((s) => s.volume ?? 0))
  const ehRisco = classificacao === 'Risco'
  const ehRetomada = classificacao === 'Recuperação' || classificacao === 'Reativação'
  const fatorMix = ehRetomada ? config.fatorExpansaoMix : 0

  const organico = volumeBase * (config.fatorCrescimentoOrganico - 1)
  const recuperacaoRealista = ehRetomada ? Math.max(0, volumeBase - total2026) : 0
  const recuperacaoOtimista = ehRetomada ? Math.max(0, maiorHistorico - total2026) : 0

  // Anti-dupla-contagem: o share só é contabilizado no espaço NÃO coberto pela recuperação.
  const espacoShareRealista = Math.max(0, capturavel - recuperacaoRealista)
  const espacoShareOtimista = Math.max(0, capturavel - recuperacaoOtimista)
  const shareRealista =
    ehRisco || capturavel <= 0 ? 0 : Math.min(espacoShareRealista * 0.3, volumeBase * 0.08)
  const shareOtimista = ehRisco ? 0 : espacoShareOtimista

  const mix = volumeBase * fatorMix

  const montar = (
    id: SopCenarioId,
    incluiShare: number,
    incluiMix: number,
    recuperacao: number,
  ): SopCenarioResultado => {
    const memoria: SopMemoriaCalculoStep[] = []
    memoria.push({
      label: 'Volume-base normalizado',
      formula:
        vb.metodo === 'tendencia' ? 'Tendência linear 2023-2026' : 'Média ponderada (pesos do ano)',
      valor: volumeBase,
      unidade: 't',
      detalhe: vb.detalhe,
    })
    memoria.push({
      label: 'Crescimento orgânico',
      formula: `volume-base × ${(config.fatorCrescimentoOrganico - 1) * 100}%`,
      valor: round2(organico),
      unidade: 't',
    })
    let parcial = volumeBase + organico
    if (id === 'conservador') {
      memoria.push({
        label: 'Ganho de participação',
        formula: '0 — cenário conservador não considera ganho de share',
        valor: 0,
        unidade: 't',
      })
    } else {
      memoria.push({
        label: 'Ganho de participação',
        formula:
          id === 'otimista'
            ? 'share pretendido sobre o capturável (não sobreposto à recuperação)'
            : 'min(30% do capturável disponível; 8% do volume-base)',
        valor: round2(incluiShare),
        unidade: 't',
      })
      parcial += incluiShare
    }
    if (incluiMix > 0) {
      memoria.push({
        label: 'Expansão de mix (produtos a retomar)',
        formula: `volume-base × ${fatorMix * 100}%`,
        valor: round2(incluiMix),
        unidade: 't',
      })
      parcial += incluiMix
    } else {
      memoria.push({
        label: 'Expansão de mix (produtos a retomar)',
        formula: '0 — não aplicável à classificação/cenário',
        valor: 0,
        unidade: 't',
      })
    }
    if (recuperacao > 0) {
      memoria.push({
        label:
          id === 'otimista'
            ? 'Reativação total (volta ao maior histórico)'
            : 'Recuperação (volta ao volume-base)',
        formula:
          id === 'otimista' ? 'maior histórico anual − total 2026' : 'volume-base − total 2026',
        valor: round2(recuperacao),
        unidade: 't',
      })
      parcial += recuperacao
    } else {
      memoria.push({
        label: 'Recuperação',
        formula: '0 — não aplicável à classificação/cenário',
        valor: 0,
        unidade: 't',
      })
    }
    const perdas = ehRisco ? parcial * (1 - config.fatorPerdasPrevistas) : 0
    memoria.push({
      label: 'Perdas previstas (risco de churn)',
      formula: ehRisco
        ? `meta parcial × ${(1 - config.fatorPerdasPrevistas) * 100}%`
        : '0 — não aplicável',
      valor: round2(-perdas),
      unidade: 't',
    })
    parcial -= perdas
    memoria.push({
      label: `Meta ${id} calculada`,
      formula: 'volume-base + orgânico + participação + mix + recuperação − perdas',
      valor: round2(Math.max(0, parcial)),
      unidade: 't',
    })
    return { meta: round2(Math.max(0, parcial)), memoria }
  }

  return {
    conservador: montar('conservador', 0, 0, 0),
    realista: montar('realista', shareRealista, mix, recuperacaoRealista),
    otimista: montar('otimista', shareOtimista, mix, recuperacaoOtimista),
  }
}

/** Eventos atípicos: meses com volume > 2,5× a média mensal do cliente. */
export function calcularOutliersMensais(clienteId: string): SopOutlierMensal[] {
  const nfs = mockNFsCliente[clienteId] || []
  const porMes = new Map<string, number>()
  for (const nf of nfs) {
    const parts = nf.dataEmissao.split('/')
    if (parts.length !== 3) continue
    const periodo = `${parts[1]}/${parts[2]}`
    porMes.set(periodo, (porMes.get(periodo) || 0) + nf.toneladas)
  }
  if (porMes.size === 0) return []
  const media = sum([...porMes.values()]) / porMes.size
  if (media <= 0) return []
  const out: SopOutlierMensal[] = []
  for (const [periodo, volume] of porMes) {
    const ratio = round2(volume / media)
    if (volume > media * 2.5)
      out.push({ periodo, volumeTons: round2(volume), mediaMensalTons: round2(media), ratio })
  }
  return out.sort((a, b) => b.ratio - a.ratio)
}

/** Concentração HHI por família de produto (0-10000). */
export function calcularHhiFamilias(clienteId: string): {
  hhi: number | null
  familiaPrincipal: string | null
  percentualPrincipal: number | null
} {
  const produtos = mockProdutosCliente[clienteId] || []
  const porFamilia = new Map<string, number>()
  for (const p of produtos)
    porFamilia.set(p.familia, (porFamilia.get(p.familia) || 0) + p.volume12mTon)
  const total = sum([...porFamilia.values()])
  if (total <= 0 || porFamilia.size === 0)
    return { hhi: null, familiaPrincipal: null, percentualPrincipal: null }
  let hhi = 0
  let principal: [string, number] | null = null
  for (const [familia, vol] of porFamilia) {
    const share = vol / total
    hhi += (share * 100) ** 2
    if (!principal || vol > principal[1]) principal = [familia, vol]
  }
  return {
    hhi: round2(hhi),
    familiaPrincipal: principal ? principal[0] : null,
    percentualPrincipal: principal ? round2((principal[1] / total) * 100) : null,
  }
}
