/**
 * Motor de cálculo do S&OP | Planejamento Comercial (dinâmico por ano + versão).
 *
 * Tudo deriva de SopConfigDinamica (anos do histórico + pesos + método) e da
 * base SAP/CRM existente — nenhum ano é fixo. Percentuais consolidados sempre
 * a partir dos TOTAIS, nunca média/soma de percentuais individuais.
 */

import type {
  SopConfigDinamica,
  SopAnoParametro,
  SopGridRowDinamico,
  SopRepresentanteLinha,
  SopRepresentanteTotal,
  SopRepresentanteKpis,
  SopDestaque,
  SopSelecaoPlanejamento,
} from '@/types/sop2027_dinamico'
import type { SopGridRow } from '@/types/sop2027'

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function sum(arr: number[]): number {
  return arr.reduce((a, b) => a + b, 0)
}

/** Anos do histórico selecionados (históricoInicio..historicoFim). */
export function anosHistorico(
  sel: Pick<SopSelecaoPlanejamento, 'historicoInicio' | 'historicoFim'>,
): number[] {
  const anos: number[] = []
  for (let a = sel.historicoInicio; a <= sel.historicoFim; a++) anos.push(a)
  return anos
}

/** Rótulo de coluna: "Realizado 2023 (t)"… "Projetado 2026 (t)" quando = ano em andamento. */
export function labelAno(ano: number, anoReferenciaProjetado: number): string {
  return ano === anoReferenciaProjetado ? `Projetado ${ano} (t)` : `Realizado ${ano} (t)`
}

/** Volume do cliente num exercício — null quando sem dado real (nunca zero). */
export function volumeDoAno(row: SopGridRow, ano: number): number | null {
  const key = `y${ano}` as keyof SopGridRow['volumesAnuais']
  return (row.volumesAnuais[key] as number | null) ?? null
}

/**
 * Volume consolidado do exercício em andamento (último do histórico):
 * realizado + projetado (fechamento estimado). Exercícios futuros ou meses
 * futuros NUNCA entram como zero — vêm null.
 */
export function volumeFechamento(
  row: SopGridRow,
  ano: number,
  anoPlanejamento: number,
): number | null {
  if (ano === anoPlanejamento - 1) return row.total2026 // já é realizado+projetado
  return volumeDoAno(row, ano)
}

// ------------------------------------------------------------------
// Parâmetros por ano — default coerente com a seleção
// ------------------------------------------------------------------
export function buildAnosParametros(sel: {
  historicoInicio: number
  historicoFim: number
  anoPlanejamento: number
}): SopAnoParametro[] {
  const anos = anosHistorico(sel)
  const n = anos.length || 1
  // Peso linearmente crescente (mais recente pesa mais), somando 100%.
  const pesos = anos.map((_, i) => (i + 1) / ((n * (n + 1)) / 2))
  return anos.map((ano, i) => ({
    ano,
    pesoPercent: round2(pesos[i] * 100),
    considerar: true,
    crescimentoReferenciaPercent: ano === sel.anoPlanejamento - 1 ? 3 : 0,
    tratamentoIncompleto: ano === sel.anoPlanejamento - 1 ? 'anualizar' : 'considerar_realizado',
    tratamentoExtraordinarias: 'incluir',
    tratamentoInativos: 'incluir',
  }))
}

/** Soma dos pesos dos exercícios considerados (0–100). */
export function somaPesos(anos: SopAnoParametro[]): number {
  return round2(sum(anos.filter((a) => a.considerar).map((a) => a.pesoPercent)))
}

// ------------------------------------------------------------------
// Séries / agregações de cliente
// ------------------------------------------------------------------
function serieCliente(
  row: SopGridRow,
  anos: number[],
  params: Map<number, SopAnoParametro>,
  anoPlanejamento: number,
): { ano: number; volume: number | null; peso: number }[] {
  return anos.map((ano) => {
    const p = params.get(ano)
    let vol = volumeDoAno(row, ano)
    if (p && !p.considerar) vol = null
    if (p && p.tratamentoIncompleto === 'ignorar' && vol !== null && ano === anoPlanejamento - 1) {
      vol = null
    }
    return { ano, volume: vol, peso: p?.considerar ? p.pesoPercent / 100 : 0 }
  })
}

/**
 * Volume-base por cliente conforme o método configurado.
 * Retorna também o rótulo para a memória de cálculo.
 */
export function calcularVolumeBaseDinamico(
  row: SopGridRow,
  anos: number[],
  params: Map<number, SopAnoParametro>,
  config: SopConfigDinamica,
): { volume: number | null; memoria: string } {
  const serie = serieCliente(row, anos, params, config.anoPlanejamento)
  const comDado = serie.filter((s) => s.volume !== null && s.volume > 0)
  if (comDado.length === 0) return { volume: null, memoria: 'Sem dados SAP no período selecionado' }

  const somaPesosAtivos = sum(serie.filter((s) => s.peso > 0).map((s) => s.peso))

  switch (config.metodo) {
    case 'media_simples': {
      return {
        volume: round2(sum(comDado.map((s) => s.volume!)) / comDado.length),
        memoria: `Média simples de ${comDado.length} exercício(s)`,
      }
    }
    case 'media_ponderada':
    case 'combinado_potencial': {
      let num = 0
      let den = 0
      for (const s of serie) {
        if (s.volume !== null && s.volume > 0 && s.peso > 0) {
          num += s.volume * s.peso
          den += s.peso
        }
      }
      const pond = den > 0 ? num / den : 0
      if (config.metodo === 'media_ponderada')
        return { volume: round2(pond), memoria: `Média ponderada (Σpesos ${round2(den * 100)}%)` }
      // combinado_potencial: concilia com o potencial capturável (média 50/50 ponderada pela confiança)
      const capturavel = row.potencialCapturavelTons ?? 0
      const atual = volumeFechamento(row, anos[anos.length - 1], config.anoPlanejamento) ?? 0
      const alvo = atual + capturavel
      const combinado = alvo > 0 && pond > 0 ? (pond + alvo) / 2 : pond
      return {
        volume: round2(combinado),
        memoria: `Média ponderada conciliada com potencial (alvo ${round2(alvo)} t)`,
      }
    }
    case 'tendencia': {
      const pts = serie.filter((s) => s.volume !== null) as { ano: number; volume: number }[]
      if (pts.length < 2) {
        // Não há série para tendência — cai para a ponderada com aviso na memória.
        let num = 0
        let den = 0
        for (const s of serie) {
          if (s.volume !== null && s.volume > 0 && s.peso > 0) {
            num += s.volume * s.peso
            den += s.peso
          }
        }
        return {
          volume: den > 0 ? round2(num / den) : null,
          memoria: 'Série insuficiente para tendência — usada média ponderada',
        }
      }
      const n = pts.length
      const xBar = sum(pts.map((p) => p.ano)) / n
      const yBar = sum(pts.map((p) => p.volume)) / n
      const cov = sum(pts.map((p) => (p.ano - xBar) * (p.volume - yBar)))
      const varX = sum(pts.map((p) => (p.ano - xBar) ** 2))
      const projetado = varX > 0 ? yBar + (cov / varX) * (config.anoPlanejamento - xBar) : yBar
      return {
        volume: round2(Math.max(0, projetado)),
        memoria: `Tendência linear projetada para ${config.anoPlanejamento} (${n} exercícios)`,
      }
    }
    case 'ultimo_exercicio': {
      const ultimo = serie[serie.length - 1]
      let vol = ultimo.volume
      const p = params.get(ultimo.ano)
      if (
        p &&
        p.tratamentoIncompleto === 'anualizar' &&
        ultimo.volume !== null &&
        ultimo.ano === config.anoPlanejamento - 1
      ) {
        vol = volumeFechamento(row, ultimo.ano, config.anoPlanejamento)
      }
      return {
        volume: vol !== null ? round2(vol) : null,
        memoria: `Fechamento do exercício ${ultimo.ano}`,
      }
    }
  }
}

/**
 * Aplica o crescimento de referência dos exercícios + fator do ano planejado
 * ao volume-base → meta sugerida (realista) do cliente.
 */
export function calcularMetaCliente(
  volumeBase: number | null,
  row: SopGridRow,
  params: Map<number, SopAnoParametro>,
  config: SopConfigDinamica,
): { meta: number | null; memoria: string } {
  if (volumeBase === null) return { meta: null, memoria: 'Sem base histórica — meta não sugerida' }
  const crescRef = sum(
    params
      ? [...params.values()].filter((p) => p.considerar).map((p) => p.crescimentoReferenciaPercent)
      : [],
  )
  const meta = volumeBase * (1 + crescRef / 100)
  return {
    meta: round2(Math.max(0, meta)),
    memoria: `${volumeBase} t × (1 + ${round2(crescRef)}%) — crescimento de referência parametrizado`,
  }
}

// ------------------------------------------------------------------
// Conversão SopGridRow (2027 fixo) → linha dinâmica
// ------------------------------------------------------------------
export function converterLinhaDinamica(
  row: SopGridRow,
  anos: number[],
  params: Map<number, SopAnoParametro>,
  config: SopConfigDinamica,
): SopGridRowDinamico {
  const baseInfo = calcularVolumeBaseDinamico(row, anos, params, config)
  const metaInfo = calcularMetaCliente(baseInfo.volume, row, params, config)
  const ultimoAno = anos[anos.length - 1]
  const ultimo = volumeFechamento(row, ultimoAno, config.anoPlanejamento)

  const metaSugerida = metaInfo.meta
  const metaProposta = row.metaVendedor ?? null
  const metaAprovada = row.metaAprovada ?? null

  // Crescimento %: nunca calculado quando a base anterior é zero/indisponível.
  const baseRef = ultimo
  const refMeta = metaSugerida ?? metaProposta ?? metaAprovada
  let rotulo: string | null = null
  if (refMeta != null && (baseRef === null || baseRef <= 0)) {
    rotulo = row.total2026 === null ? 'Reativação' : 'Novo negócio'
  }
  const crescimento =
    refMeta != null && baseRef !== null && baseRef > 0
      ? round2(((refMeta - baseRef) / baseRef) * 100)
      : null

  const faturamentoHistorico = row.faturamentoAnualBRL
    ? sum(
        anos.map((a) => (row.faturamentoAnualBRL as Record<string, number | null>)[`y${a}`] ?? 0),
      ) || null
    : null
  const precoMedio =
    row.faturamentoAnualBRL && faturamentoHistorico
      ? faturamentoHistorico / Math.max(1, sum(anos.map((a) => volumeDoAno(row, a) ?? 0)))
      : (config.precoMedioTonBRL ?? 6000)
  const faturamentoPrevisto = refMeta != null ? round2(refMeta * precoMedio) : null

  const volumesPorAno = anos.map((a) => ({ ano: a, volume: volumeDoAno(row, a) }))

  return {
    ...row,
    volumesPorAno,
    mediaHistoricaAnual: baseInfo.volume,
    mediaMensal: baseInfo.volume !== null ? round2(baseInfo.volume / 12) : null,
    ultimoExercicio: ultimo,
    metaSugerida,
    metaProposta,
    metaAprovada,
    metaVigente: metaAprovada ?? metaProposta ?? metaSugerida,
    rotuloCrescimento: rotulo,
    crescimentoPrevistoPercent: crescimento,
    incrementoTons: refMeta != null && baseRef !== null ? round2(refMeta - baseRef) : null,
    faturamentoHistoricoBRL: faturamentoHistorico,
    faturamentoPrevistoBRL: faturamentoPrevisto,
    memoriaBase: baseInfo.memoria,
    memoriaMeta: metaInfo.memoria,
  }
}

// ------------------------------------------------------------------
// Grid consolidado por REPRESENTANTE (sempre soma das metas dos clientes)
// ------------------------------------------------------------------
function destaqueDaLinha(l: SopRepresentanteLinha): SopDestaque {
  if (l.crescimentoPrevistoPercent !== null) {
    if (l.crescimentoPrevistoPercent > 0.5) return 'positivo'
    if (l.crescimentoPrevistoPercent < -0.5) return 'negativo'
  }
  if (l.rotuloCrescimento === 'Novo negócio') return 'oportunidade'
  if (l.rotuloCrescimento === 'Reativação') return 'oportunidade'
  if (l.mediaHistoricaAnual === null || l.mediaHistoricaAnual <= 0) return 'alerta'
  return 'neutro'
}

/** Consolida as linhas de cliente em linhas por representante (+ total geral). */
export function consolidarPorRepresentante(
  rows: SopGridRowDinamico[],
  totalGeralHistorico: number | null,
  totalGeralMeta: number | null,
): { linhas: SopRepresentanteLinha[]; total: SopRepresentanteTotal | null } {
  const grupos = new Map<string, SopGridRowDinamico[]>()
  for (const r of rows) {
    const key = r.representanteId || 'sem-representante'
    if (!grupos.has(key)) grupos.set(key, [])
    grupos.get(key)!.push(r)
  }

  const linhas: SopRepresentanteLinha[] = []
  for (const [repId, clientes] of grupos) {
    const volumesPorAno: SopRepresentanteLinha['volumesPorAno'] = clientes[0].volumesPorAno.map(
      (v) => ({
        ano: v.ano,
        volume: clientes.some((c) => volumeDoAno(c, v.ano) !== null)
          ? round2(sum(clientes.map((c) => volumeDoAno(c, v.ano) ?? 0)))
          : null,
      }),
    )
    const medias = clientes.map((c) => c.mediaHistoricaAnual).filter((m): m is number => m !== null)
    const metas = clientes.map((c) => c.metaVigente).filter((m): m is number => m !== null)
    const ultimos = clientes.map((c) => c.ultimoExercicio).filter((u): u is number => u !== null)
    const potenciais = clientes
      .map((c) => c.potencialTotalTons)
      .filter((p): p is number => p !== null)
    const faturHist = clientes
      .map((c) => c.faturamentoHistoricoBRL)
      .filter((f): f is number => f !== null)
    const faturPrev = clientes
      .map((c) => c.faturamentoPrevistoBRL)
      .filter((f): f is number => f !== null)

    const totalUltimo = round2(sum(ultimos))
    const totalMeta = metas.length ? round2(sum(metas)) : null
    const totalHistAnos = round2(sum(volumesPorAno.map((v) => v.volume ?? 0)))
    const crescimento =
      totalUltimo > 0 && totalMeta !== null
        ? round2(((totalMeta - totalUltimo) / totalUltimo) * 100)
        : null
    const rotuloCresc =
      totalMeta !== null && totalUltimo <= 0
        ? clientes.some((c) => c.rotuloCrescimento === 'Novo negócio')
          ? 'Novo negócio'
          : 'Reativação'
        : null

    const faturamentoHistorico = faturHist.length ? round2(sum(faturHist)) : null
    const faturamentoPrevisto = faturPrev.length ? round2(sum(faturPrev)) : null

    const linha: SopRepresentanteLinha = {
      representanteId: repId,
      representanteNome: clientes[0].representanteNome || 'Carteira sem representante',
      regiao: [...new Set(clientes.map((c) => c.regiao))].sort().join(', '),
      clientesCount: clientes.length,
      clientesAtivos: clientes.filter((c) => (c.total2026 ?? 0) > 0).length,
      clientesInativos: clientes.filter((c) => c.total2026 === null || c.total2026 <= 0).length,
      volumesPorAno,
      mediaHistoricaAnual: medias.length ? round2(sum(medias)) : null,
      mediaMensal: medias.length ? round2(sum(medias) / 12) : null,
      ultimoExercicio: ultimos.length ? totalUltimo : null,
      potencialCarteira: potenciais.length ? round2(sum(potenciais)) : null,
      metaConservadora: metas.length ? round2(sum(clientes.map((c) => c.metaConservadora))) : null,
      metaRealista: metas.length ? round2(sum(clientes.map((c) => c.metaRealista))) : null,
      metaOtimista: metas.length ? round2(sum(clientes.map((c) => c.metaOtimista))) : null,
      metaSugerida: totalMeta,
      metaProposta: clientes.some((c) => c.metaProposta !== null)
        ? round2(sum(clientes.map((c) => c.metaProposta ?? 0)))
        : null,
      metaAprovada: clientes.some((c) => c.metaAprovada !== null)
        ? round2(sum(clientes.map((c) => c.metaAprovada ?? 0)))
        : null,
      aumentoPrevistoTons: totalMeta !== null ? round2(totalMeta - totalUltimo) : null,
      crescimentoPrevistoPercent: crescimento,
      rotuloCrescimento: rotuloCresc,
      faturamentoHistoricoBRL: faturamentoHistorico,
      faturamentoPrevistoBRL: faturamentoPrevisto,
      aumentoFaturamentoBRL:
        faturamentoHistorico !== null && faturamentoPrevisto !== null
          ? round2(faturamentoPrevisto - faturamentoHistorico)
          : null,
      crescimentoFaturamentoPercent:
        faturamentoHistorico !== null && faturamentoHistorico > 0 && faturamentoPrevisto !== null
          ? round2(((faturamentoPrevisto - faturamentoHistorico) / faturamentoHistorico) * 100)
          : null,
      representatividadeHistoricaPercent:
        totalGeralHistorico && totalGeralHistorico > 0
          ? round2((totalHistAnos / totalGeralHistorico) * 100)
          : null,
      representatividadeProjetadaPercent:
        totalGeralMeta && totalGeralMeta > 0 && totalMeta !== null
          ? round2((totalMeta / totalGeralMeta) * 100)
          : null,
      variacaoParticipacaoPP:
        totalGeralHistorico &&
        totalGeralHistorico > 0 &&
        totalGeralMeta &&
        totalGeralMeta > 0 &&
        totalMeta !== null
          ? round2((totalMeta / totalGeralMeta) * 100 - (totalHistAnos / totalGeralHistorico) * 100)
          : null,
      statusAprovacao: clientes.every((c) => c.statusAprovacao === 'aprovada')
        ? 'aprovada'
        : clientes.every((c) => c.statusAprovacao === 'pendente')
          ? 'pendente'
          : 'em_aprovacao',
      destaque: 'neutro',
      clientes,
    }
    linha.destaque = destaqueDaLinha(linha)
    linhas.push(linha)
  }

  linhas.sort((a, b) =>
    a.representanteId === 'sem-representante'
      ? 1
      : b.representanteId === 'sem-representante'
        ? -1
        : (b.metaSugerida ?? 0) - (a.metaSugerida ?? 0),
  )

  if (linhas.length === 0) return { linhas, total: null }
  const volumesPorAno: SopRepresentanteTotal['volumesPorAno'] = linhas[0].volumesPorAno.map(
    (v) => ({
      ano: v.ano,
      volume: round2(
        sum(linhas.map((l) => l.volumesPorAno.find((x) => x.ano === v.ano)?.volume ?? 0)),
      ),
    }),
  )
  const totalUltimo = round2(sum(linhas.map((l) => l.ultimoExercicio ?? 0)))
  const totalMeta = linhas.some((l) => l.metaSugerida !== null)
    ? round2(sum(linhas.map((l) => l.metaSugerida ?? 0)))
    : null
  const faturamentoHistorico = linhas.some((l) => l.faturamentoHistoricoBRL !== null)
    ? round2(sum(linhas.map((l) => l.faturamentoHistoricoBRL ?? 0)))
    : null
  const faturamentoPrevisto = linhas.some((l) => l.faturamentoPrevistoBRL !== null)
    ? round2(sum(linhas.map((l) => l.faturamentoPrevistoBRL ?? 0)))
    : null
  const total: SopRepresentanteTotal = {
    volumesPorAno,
    mediaHistoricaAnual: linhas.some((l) => l.mediaHistoricaAnual !== null)
      ? round2(sum(linhas.map((l) => l.mediaHistoricaAnual ?? 0)))
      : null,
    ultimoExercicio: totalUltimo,
    potencialCarteira: round2(sum(linhas.map((l) => l.potencialCarteira ?? 0))),
    metaConservadora: round2(sum(linhas.map((l) => l.metaConservadora ?? 0))),
    metaRealista: round2(sum(linhas.map((l) => l.metaRealista ?? 0))),
    metaOtimista: round2(sum(linhas.map((l) => l.metaOtimista ?? 0))),
    metaSugerida: totalMeta,
    metaProposta: linhas.some((l) => l.metaProposta !== null)
      ? round2(sum(linhas.map((l) => l.metaProposta ?? 0)))
      : null,
    metaAprovada: linhas.some((l) => l.metaAprovada !== null)
      ? round2(sum(linhas.map((l) => l.metaAprovada ?? 0)))
      : null,
    aumentoPrevistoTons: totalMeta !== null ? round2(totalMeta - totalUltimo) : null,
    crescimentoPrevistoPercent:
      totalUltimo > 0 && totalMeta !== null
        ? round2(((totalMeta - totalUltimo) / totalUltimo) * 100)
        : null,
    faturamentoHistoricoBRL: faturamentoHistorico,
    faturamentoPrevistoBRL: faturamentoPrevisto,
    aumentoFaturamentoBRL:
      faturamentoHistorico !== null && faturamentoPrevisto !== null
        ? round2(faturamentoPrevisto - faturamentoHistorico)
        : null,
    crescimentoFaturamentoPercent:
      faturamentoHistorico !== null && faturamentoHistorico > 0 && faturamentoPrevisto !== null
        ? round2(((faturamentoPrevisto - faturamentoHistorico) / faturamentoHistorico) * 100)
        : null,
  }
  return { linhas, total }
}

// ------------------------------------------------------------------
// KPIs da aba Meta Representante (todos respeitam os filtros)
// ------------------------------------------------------------------
export function calcularKpisRepresentante(linhas: SopRepresentanteLinha[]): SopRepresentanteKpis {
  const totalUltimo = sum(linhas.map((l) => l.ultimoExercicio ?? 0))
  const totalMeta = sum(linhas.map((l) => l.metaSugerida ?? 0))
  const totalFatPrev = sum(linhas.map((l) => l.faturamentoPrevistoBRL ?? 0))
  const totalFatHist = sum(linhas.map((l) => l.faturamentoHistoricoBRL ?? 0))
  const medias = linhas.map((l) => l.mediaHistoricaAnual ?? 0)
  return {
    totalRepresentantes: linhas.length,
    totalClientesAtivos: sum(linhas.map((l) => l.clientesAtivos)),
    mediaAnualHistorica: medias.length ? round2(sum(medias)) : null,
    volumeUltimoExercicio: round2(totalUltimo),
    metaTotalExercicio: linhas.some((l) => l.metaSugerida !== null) ? round2(totalMeta) : null,
    incrementoPrevistoTons: linhas.some((l) => l.metaSugerida !== null)
      ? round2(totalMeta - totalUltimo)
      : null,
    crescimentoPrevistoPercent:
      totalUltimo > 0 && linhas.some((l) => l.metaSugerida !== null)
        ? round2(((totalMeta - totalUltimo) / totalUltimo) * 100)
        : null,
    faturamentoPrevistoBRL: linhas.some((l) => l.faturamentoPrevistoBRL !== null)
      ? round2(totalFatPrev)
      : null,
    aumentoFaturamentoBRL: linhas.some((l) => l.faturamentoPrevistoBRL !== null)
      ? round2(totalFatPrev - totalFatHist)
      : null,
    representantesPendentes: linhas.filter((l) => l.statusAprovacao !== 'aprovada').length,
  }
}
