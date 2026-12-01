/**
 * S&OP 2027 — Serviço de dados
 *
 * Regra de governança: todos os números de REALIZADO vêm dos datasets SAP/CRM
 * já carregados no app (mockCommercialData → que espelham a base QLIK/SAP).
 * NUNCA inventamos valores: onde não houver histórico, o campo vem `null`
 * e a UI mostra "—" com a explicação "Sem dados SAP no período".
 *
 * A meta aprovada, o potencial editado e a classificação do gestor são
 * persistidos na coleção PocketBase `sop_meta` (fallback offline em
 * localStorage para sessões QAS sem backend).
 */

import pb from '@/lib/pocketbase/client'
import { mockClientes, mockProdutosCliente, mockNFsCliente } from '@/data/mockCommercialData'
import { crmStorage } from '@/lib/crm-storage'
import { calcularCenariosMeta } from './sop2027_cenarios'
import type {
  Sop2027Config,
  SopBaseHistorica,
  SopAnaliseCliente,
  SopPotencial,
  SopGridRow,
  SopDashboardKpis,
  SopClassificacao,
  SopMemoriaCalculoStep,
  SopMetricMode,
  Sop2027Filters,
  SopTendenciaLabel,
  SopMetaCliente,
} from '@/types/sop2027'

const PB_META = 'sop_meta'
const PB_ANALISE = 'sop_analise_cliente'
const PB_POTENCIAL = 'sop_potencial'
const PB_CONFIG = 'sop_config'
const PB_AUDIT = 'sop_audit'
const LS_FALLBACK = 'crm360:sop2027_local_overrides_v1'

// ------------------------------------------------------------------
// Config padrão (pesos anuais parametrizáveis)
// ------------------------------------------------------------------
export const DEFAULT_SOP2027_CONFIG: Sop2027Config = {
  anoPlanejamento: 2027,
  pesosAnuais: { y2023: 0.1, y2024: 0.2, y2025: 0.3, y2026: 0.4 },
  metodo: 'ponderado',
  fatorCrescimentoOrganico: 1.03,
  fatorGanhoParticipacao: 1.05,
  fatorExpansaoMix: 1.02,
  fatorPerdasPrevistas: 0.97,
  precoMedioTonBRL: 6000,
  margemMediaPercent: 18,
  updatedAt: new Date().toISOString(),
  updatedBy: 'Sistema CIAFAL',
}

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------
function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function sum(arr: number[]): number {
  return arr.reduce((a, b) => a + b, 0)
}

/** Média ponderada dos anos com dado (ignora null — não trata ausência como zero). */
function mediaPonderada(
  serie: { ano: number; volume: number | null }[],
  pesos: Sop2027Config['pesosAnuais'],
): number | null {
  let num = 0
  let den = 0
  for (const s of serie) {
    const pesoKey = `y${s.ano}` as keyof Sop2027Config['pesosAnuais']
    const peso = pesos[pesoKey]
    if (s.volume !== null && s.volume > 0 && peso > 0) {
      num += s.volume * peso
      den += peso
    }
  }
  return den > 0 ? round2(num / den) : null
}

/** Tendência por regressão linear simples sobre os anos com dado. */
function tendenciaLinear(serie: { ano: number; volume: number | null }[]): number | null {
  const pts = serie.filter((s) => s.volume !== null) as { ano: number; volume: number }[]
  if (pts.length < 2) return null
  const n = pts.length
  const xBar = sum(pts.map((p) => p.ano)) / n
  const yBar = sum(pts.map((p) => p.volume)) / n
  const cov = sum(pts.map((p) => (p.ano - xBar) * (p.volume - yBar)))
  const varX = sum(pts.map((p) => (p.ano - xBar) ** 2))
  if (varX === 0) return null
  return round2(yBar + (cov / varX) * (2026 - xBar)) // valor anualizado p/ 2026
}

function labelTendencia(slope: number | null): SopTendenciaLabel {
  if (slope === null) return 'sem-dados'
  if (slope >= 5) return 'alta'
  if (slope >= 0) return 'estavel'
  if (slope >= -10) return 'baixa'
  return 'queda'
}

// ------------------------------------------------------------------
// BASE HISTÓRICA — derivada exclusivamente dos dados SAP/CRM existentes
// ------------------------------------------------------------------
function anoDe(isoDateBR: string): number {
  // datas no dataset SAP estão em dd/MM/yyyy
  const parts = isoDateBR.split('/')
  return parts.length === 3 ? parseInt(parts[2], 10) : NaN
}

/** Extrai volume anual por cliente (t) das NFs + produtos do dataset SAP/CRM. */
export function buildBaseHistorica(): Map<string, SopBaseHistorica> {
  const mapa = new Map<string, SopBaseHistorica>()

  for (const c of mockClientes) {
    const nfs = (mockNFsCliente[c.id] || []).filter((nf) => {
      // Exclusões governadas (mesmas regras do recorrencia_service):
      // devoluções/remessas não são faturamento — dataset SAP já só traz
      // NFs de venda 'Entregue'/'Faturada'; industrialização entra excluída
      // via gruposExcluidos no serviço de recorrência.
      return nf.statusEntrega === 'Entregue' || nf.statusEntrega === 'Faturada'
    })

    const volumes: Record<number, number | null> = {
      2023: null,
      2024: null,
      2025: null,
      2026: null,
    }
    const faturamento: Record<number, number | null> = {
      2023: null,
      2024: null,
      2025: null,
      2026: null,
    }
    for (const nf of nfs) {
      const ano = anoDe(nf.dataEmissao)
      if (isNaN(ano) || ano < 2023 || ano > 2026) continue
      volumes[ano] = (volumes[ano] ?? 0) + nf.toneladas
      faturamento[ano] = (faturamento[ano] ?? 0) + nf.valorTotal
    }

    // 2026: diferencia realizado (NFs emitidas) × projetado (fechamento).
    const realizado2026 = volumes[2026]
    // Projetado 2026: só faz sentido diferenciar quando o ano está em curso
    // (dataset tem realizado + YTD). Projeção = média mensal do realizado 2026
    // levada aos 12 meses, menos o já realizado. Sem realizado → sem projeção.
    const projetado2026 = (() => {
      if (realizado2026 === null || realizado2026 <= 0) return null
      const meses = new Set(
        nfs
          .filter((nf) => anoDe(nf.dataEmissao) === 2026)
          .map((nf) => nf.dataEmissao.split('/')[1]),
      )
      const mesesComNF = Math.max(1, meses.size)
      if (mesesComNF >= 12) return 0 // ano fechado: nada a projetar
      return round2((realizado2026 / mesesComNF) * 12 - realizado2026)
    })()

    const frequencia = new Set(nfs.map((nf) => nf.dataEmissao).filter((d) => !isNaN(anoDe(d))))

    // Preço médio/t: faturamento / volume por ano, se houver volume.
    const precoMedioPorTon: Record<number, number | null> = {
      2023: null,
      2024: null,
      2025: null,
      2026: null,
    }
    for (const ano of [2023, 2024, 2025, 2026]) {
      if (volumes[ano] && volumes[ano]! > 0 && faturamento[ano]) {
        precoMedioPorTon[ano] = round2(faturamento[ano]! / volumes[ano]!)
      }
    }

    // Sazonalidade mensal: média de volume por mês (sobre anos com dado)
    const mesesAgg: number[] = Array(12).fill(0)
    let mesesComDado = 0
    for (const nf of nfs) {
      const ano = anoDe(nf.dataEmissao)
      if (isNaN(ano) || ano < 2023 || ano > 2026) continue
      const mes = parseInt(nf.dataEmissao.split('/')[1], 10) - 1
      if (mes >= 0 && mes < 12) {
        mesesAgg[mes] += nf.toneladas
        mesesComDado++
      }
    }
    const sazonalidadeMensal =
      mesesComDado > 0
        ? mesesAgg.map((v) => round2(v / Math.max(1, Math.ceil(mesesComDado / 12))))
        : null

    const volumeTotal = sum(Object.values(volumes).filter((v): v is number => v !== null))
    const precoMedioGeral =
      volumeTotal > 0
        ? round2(
            sum(Object.values(faturamento).filter((v): v is number => v !== null)) / volumeTotal,
          )
        : null

    mapa.set(c.id, {
      clienteId: c.id,
      codigoSap: c.sapCode,
      nomeFantasia: c.nomeFantasia || c.razaoSocial,
      grupoEconomico: c.subsegmento || c.segmento,
      vendedorId: c.vendedorId,
      vendedorNome: c.vendedor,
      representanteId: c.supervisorId,
      representanteNome: c.supervisor,
      regiao: `${c.cidade}/${c.uf}`,
      volumesAnuais: {
        y2023: volumes[2023],
        y2024: volumes[2024],
        y2025: volumes[2025],
        y2026: volumes[2026],
      },
      projetado2026: projetado2026,
      total2026:
        volumes[2026] !== null || projetado2026 !== null
          ? round2((volumes[2026] ?? 0) + (projetado2026 ?? 0))
          : null,
      faturamentoAnualBRL: {
        y2023: faturamento[2023],
        y2024: faturamento[2024],
        y2025: faturamento[2025],
        y2026: faturamento[2026],
      },
      precoMedioTonBRL: precoMedioPorTon,
      precoMedioTonGeral: precoMedioGeral,
      frequenciaComprasAno:
        Object.values(volumes).some((v) => v !== null) && volumeTotal > 0
          ? round2(
              frequencia.size /
                Math.max(1, [2023, 2024, 2025, 2026].filter((a) => volumes[a] !== null).length),
            )
          : null,
      ultimaCompraData: c.ultimaCompraData || null,
      volumeMedioMensalTons:
        volumeTotal > 0
          ? round2(
              volumeTotal /
                Math.max(
                  1,
                  [2023, 2024, 2025, 2026].filter((a) => volumes[a] !== null).length * 12,
                ),
            )
          : null,
      sazonalidadeMensal,
      fonteRealizado: 'SAP_ECC_via_QLIK',
    })
  }
  return mapa
}

// ------------------------------------------------------------------
// ANÁLISE POR CLIENTE (tendência, sazonalidade, produtos, risco, classificação)
// ------------------------------------------------------------------
function classificarAutomatico(
  base: SopBaseHistorica,
  analise: Pick<SopAnaliseCliente, 'tendenciaPercentAnual' | 'riscoPerda'>,
): SopClassificacao {
  const nuncaComprou = Object.values(base.volumesAnuais).every((v) => v === null || v === 0)
  if (nuncaComprou) return 'Novos clientes'
  if (analise.riscoPerda === 'critico') return 'Risco'
  if (base.total2026 === null || base.total2026 === 0) return 'Reativação'
  const t = analise.tendenciaPercentAnual
  if (t === null) return 'Manutenção'
  if (t >= 8) return 'Expansão'
  if (t >= 2) return 'Crescimento orgânico'
  if (t >= -2) return 'Manutenção'
  if (base.total2026 !== null && base.total2026 > 0 && t < -10) return 'Risco'
  return 'Recuperação'
}

function buildAnalise(base: SopBaseHistorica): SopAnaliseCliente {
  const serie = [2023, 2024, 2025, 2026].map((ano) => ({
    ano,
    volume: base.volumesAnuais[`y${ano}` as keyof SopBaseHistorica['volumesAnuais']],
  }))
  const slope = tendenciaLinear(serie)
  const baseRef = mediaPonderada(serie, DEFAULT_SOP2027_CONFIG.pesosAnuais)
  const tendenciaPercentAnual =
    slope !== null && baseRef && baseRef > 0 ? round2(((slope - baseRef) / baseRef) * 100) : null

  // Regularidade: % dos anos com compra
  const anosComCompra = serie.filter((s) => s.volume !== null && s.volume > 0).length
  const regularidadePercent = anosComCompra > 0 ? round2((anosComCompra / 4) * 100) : null

  // Produtos que deixou de comprar (dataset SAP/CRM: status 'Parou' / 'Reduziu')
  const produtos = mockProdutosCliente[base.clienteId] || []
  const produtosAbandonados = produtos
    .filter((p) => p.status === 'Parou')
    .map((p) => ({ codigo: p.codigo, descricao: p.descricao, ultimaCompra: p.ultimaCompraData }))
  const mixRisco = produtos.some((p) => p.status === 'Reduziu' && p.volume12mTon > 10)

  // Dependência de família: concentração por família nos produtos do cliente
  const porFamilia = new Map<string, number>()
  for (const p of produtos)
    porFamilia.set(p.familia, (porFamilia.get(p.familia) || 0) + p.volume12mTon)
  const totalFam = sum([...porFamilia.values()])
  const familiaPrincipal =
    totalFam > 0 ? [...porFamilia.entries()].sort((a, b) => b[1] - a[1])[0] : null
  const dependenciaFamiliaPercent =
    familiaPrincipal && totalFam > 0 ? round2((familiaPrincipal[1] / totalFam) * 100) : null

  // Risco de perda: recência + tendência + queda de mix
  const diasSemCompra = base.ultimaCompraData ? anoDe(base.ultimaCompraData) : NaN
  const riscoPerda: SopAnaliseCliente['riscoPerda'] = (() => {
    if (isNaN(diasSemCompra)) return 'indefinido'
    if (diasSemCompra < 2025) return 'critico' // sem compra após 2024 → crítico
    if (mixRisco || (tendenciaPercentAnual !== null && tendenciaPercentAnual < -10)) return 'alto'
    if (tendenciaPercentAnual !== null && tendenciaPercentAnual < -2) return 'moderado'
    return 'baixo'
  })()

  const classificacao = classificarAutomatico(base, { tendenciaPercentAnual, riscoPerda })

  return {
    clienteId: base.clienteId,
    codigoSap: base.codigoSap,
    tendenciaPercentAnual,
    tendenciaLabel: labelTendencia(slope),
    sazonalidadeMensal: base.sazonalidadeMensal,
    regularidadePercent,
    produtosAbandonados,
    dependenciaFamiliaPercent,
    familiaPrincipal: familiaPrincipal ? familiaPrincipal[0] : null,
    riscoPerda,
    classificacao,
    classificacaoEditada: false,
    justificativaGestor: null,
  }
}

// ------------------------------------------------------------------
// POTENCIAL — nunca assume histórico Ciafal = potencial total
// ------------------------------------------------------------------
function potencialInferido(base: SopBaseHistorica): number | null {
  // Inferência conservadora: potencial de mercado ≈ volume atual / participação
  // pretendida mínima (10%). Se não houver volume, não há base para inferir.
  const volume = base.total2026
  if (!volume || volume <= 0) return null
  return round2(volume / 0.1)
}

function buildPotencial(base: SopBaseHistorica, editado?: Partial<SopPotencial>): SopPotencial {
  const volumeAtual = base.total2026 ?? 0
  const potencialTotal = editado?.potencialTotalTons ?? potencialInferido(base)
  const participacaoAtual =
    potencialTotal && potencialTotal > 0 ? round2((volumeAtual / potencialTotal) * 100) : null
  const participacaoPretendida =
    editado?.participacaoPretendidaPercent ?? Math.min(30, (participacaoAtual ?? 0) + 10)
  const potencialCapturavel =
    potencialTotal !== null
      ? round2(potencialTotal * (participacaoPretendida / 100) - volumeAtual)
      : null

  return {
    clienteId: base.clienteId,
    potencialTotalTons: potencialTotal,
    participacaoAtualPercent: participacaoAtual,
    participacaoPretendidaPercent: round2(participacaoPretendida),
    potencialCapturavelTons: potencialCapturavel,
    nivelConfianca: editado?.nivelConfianca ?? 'media',
    fonte: editado?.fonte ?? 'inferencia_ia',
    updatedAt: editado?.updatedAt ?? new Date().toISOString(),
    updatedBy: editado?.updatedBy ?? 'Sistema (inferência IA)',
  }
}

// ------------------------------------------------------------------
// META 2027 — memória de cálculo completa
// ------------------------------------------------------------------
export function calcularMeta2027(
  base: SopBaseHistorica,
  potencial: SopPotencial,
  config: Sop2027Config,
  classificacao: SopClassificacao,
): { meta: number; memoria: SopMemoriaCalculoStep[] } {
  const memoria: SopMemoriaCalculoStep[] = []
  const serie = [2023, 2024, 2025, 2026].map((ano) => ({
    ano,
    volume: base.volumesAnuais[`y${ano}` as keyof SopBaseHistorica['volumesAnuais']],
  }))

  const ponderada = mediaPonderada(serie, config.pesosAnuais)
  const tend = tendenciaLinear(serie)
  const temPonderada = ponderada !== null && ponderada > 0
  const temTendencia = tend !== null && tend > 0

  // Escolha do método por perfil: base instável → ponderada; base estável → tendência
  const anosComDado = serie.filter((s) => s.volume !== null).length
  const coefVariacao =
    temPonderada && anosComDado >= 2
      ? round2(
          Math.sqrt(
            sum(
              serie
                .filter((s) => s.volume !== null)
                .map((s) => (s.volume! - (ponderada ?? 0)) ** 2),
            ) / anosComDado,
          ) / (ponderada ?? 1),
        )
      : null
  const metodoEscolhido: 'ponderado' | 'tendencia' =
    coefVariacao !== null && coefVariacao < 0.25 && temTendencia ? 'tendencia' : 'ponderado'

  const volumeBase = metodoEscolhido === 'tendencia' ? tend! : (ponderada ?? 0)

  if (metodoEscolhido === 'ponderado') {
    memoria.push({
      label: 'Volume-base (média ponderada 10/20/30/40%)',
      formula: 'Σ(volume ano × peso) ÷ Σ(pesos aplicados)',
      valor: round2(volumeBase),
      unidade: 't',
      detalhe: serie
        .filter((s) => s.volume !== null)
        .map(
          (s) =>
            `${s.ano}: ${round2(s.volume!)} t × ${config.pesosAnuais[`y${s.ano}` as keyof typeof config.pesosAnuais] * 100}%`,
        )
        .join(' · '),
    })
  } else {
    memoria.push({
      label: 'Volume-base (tendência linear 2023-2026)',
      formula: 'y = a + b·(x − x̄) avaliado em 2026',
      valor: round2(volumeBase),
      unidade: 't',
      detalhe: `Método escolhido: coef. variação ${coefVariacao} < 25% → série estável, usa tendência`,
    })
  }

  let meta = volumeBase

  // Crescimento orgânico
  const organico = volumeBase * (config.fatorCrescimentoOrganico - 1)
  meta += organico
  memoria.push({
    label: 'Crescimento orgânico',
    formula: `volume-base × ${(config.fatorCrescimentoOrganico - 1) * 100}%`,
    valor: round2(organico),
    unidade: 't',
  })

  // Ganho de participação — só para clientes com potencial capturável
  const capturavel = potencial.potencialCapturavelTons ?? 0
  const ganhoParticipacao =
    classificacao === 'Risco' || capturavel <= 0 ? 0 : Math.min(capturavel * 0.3, volumeBase * 0.08)
  meta += ganhoParticipacao
  memoria.push({
    label: 'Ganho de participação',
    formula:
      capturavel <= 0
        ? '0 — sem potencial capturável informado'
        : 'min(30% do capturável; 8% do volume-base)',
    valor: round2(ganhoParticipacao),
    unidade: 't',
  })

  // Expansão de mix — classes de retomada
  const fatorMix =
    classificacao === 'Recuperação' || classificacao === 'Reativação' ? config.fatorExpansaoMix : 0
  const mixStep = volumeBase * fatorMix
  meta += mixStep
  memoria.push({
    label: 'Expansão de mix (produtos a retomar)',
    formula: fatorMix ? `volume-base × ${fatorMix * 100}%` : '0 — não aplicável à classificação',
    valor: round2(mixStep),
    unidade: 't',
  })

  // Recuperação — classes Recuperação/Reativação: alvo ≥ volume-base
  const recuperacao =
    classificacao === 'Recuperação' || classificacao === 'Reativação'
      ? Math.max(0, volumeBase - (base.total2026 ?? 0))
      : 0
  meta += recuperacao
  memoria.push({
    label: 'Recuperação (volta ao volume-base)',
    formula: recuperacao ? 'volume-base − total 2026' : '0 — não aplicável',
    valor: round2(recuperacao),
    unidade: 't',
  })

  // Perdas previstas — Risco
  const perdas = classificacao === 'Risco' ? meta * (1 - config.fatorPerdasPrevistas) : 0
  meta -= perdas
  memoria.push({
    label: 'Perdas previstas (risco de churn)',
    formula: perdas
      ? `meta parcial × ${(1 - config.fatorPerdasPrevistas) * 100}%`
      : '0 — não aplicável',
    valor: round2(-perdas),
    unidade: 't',
  })

  memoria.push({
    label: 'Meta realista calculada',
    formula: 'volume-base + orgânico + participação + mix + recuperação − perdas',
    valor: round2(Math.max(0, meta)),
    unidade: 't',
  })

  return { meta: round2(Math.max(0, meta)), memoria }
}

// ------------------------------------------------------------------
// Serviço S&OP 2027
// ------------------------------------------------------------------
class Sop2027Service {
  private cacheBase: Map<string, SopBaseHistorica> | null = null

  private overrides: {
    metas: Record<string, Partial<SopMetaCliente>>
    potenciais: Record<string, Partial<SopPotencial>>
    classificacoes: Record<
      string,
      { classificacao: SopClassificacao; justificativa: string; by: string; at: string }
    >
  } = { metas: {}, potenciais: {}, classificacoes: {} }

  private overridesLoaded = false

  private loadOverrides() {
    if (this.overridesLoaded) return
    this.overridesLoaded = true
    try {
      const saved = crmStorage.getJSON(LS_FALLBACK, null)
      if (saved) this.overrides = { ...this.overrides, ...saved }
    } catch {
      /* storage indisponível */
    }
  }

  private persistOverrides() {
    try {
      crmStorage.setJSON(LS_FALLBACK, this.overrides)
    } catch {
      /* storage indisponível */
    }
  }

  private async audit(entry: {
    acao: 'salvar_meta' | 'reclassificar' | 'editar_potencial'
    clienteId: string
    campo: string
    valorAnterior: unknown
    valorNovo: unknown
    justificativa?: string
    usuario: string
  }) {
    const payload = {
      acao: entry.acao,
      cliente_id: entry.clienteId,
      campo: entry.campo,
      valor_anterior: String(entry.valorAnterior ?? ''),
      valor_novo: String(entry.valorNovo ?? ''),
      justificativa: entry.justificativa || '',
      usuario: entry.usuario,
    }
    try {
      await pb.collection(PB_AUDIT).create(payload)
    } catch {
      /* auditoria local QAS: falha silenciosa — o valor já persistiu no override */
    }
  }

  /** Config de pesos/anual — tenta PocketBase, fallback localStorage. */
  async getConfig(): Promise<Sop2027Config> {
    try {
      const rec = await pb.collection(PB_CONFIG).getFirstListItem(`ano_planejamento = 2027`)
      return {
        anoPlanejamento: rec.ano_planejamento,
        pesosAnuais: {
          y2023: rec.peso_2023,
          y2024: rec.peso_2024,
          y2025: rec.peso_2025,
          y2026: rec.peso_2026,
        },
        metodo: rec.metodo_default || 'ponderado',
        fatorCrescimentoOrganico: rec.fator_crescimento_organico,
        fatorGanhoParticipacao: rec.fator_ganho_participacao,
        fatorExpansaoMix: rec.fator_expansao_mix,
        fatorPerdasPrevistas: rec.fator_perdas_previstas,
        precoMedioTonBRL: rec.preco_medio_ton_brl,
        margemMediaPercent: rec.margem_media_percent,
        updatedAt: rec.updated,
        updatedBy: 'Config S&OP PocketBase',
      }
    } catch {
      return this.getLocalConfig()
    }
  }

  getLocalConfig(): Sop2027Config {
    const saved = crmStorage.getJSON<Partial<Sop2027Config> | null>(
      'crm360:sop2027_config_v1',
      null,
    )
    return saved ? { ...DEFAULT_SOP2027_CONFIG, ...saved } : { ...DEFAULT_SOP2027_CONFIG }
  }

  async saveConfig(config: Sop2027Config, usuario: string): Promise<void> {
    crmStorage.setJSON('crm360:sop2027_config_v1', { ...config, updatedBy: usuario })
    try {
      const rec = await pb.collection(PB_CONFIG).getFirstListItem(`ano_planejamento = 2027`)
      await pb.collection(PB_CONFIG).update(rec.id, { ...this.toPbConfig(config) })
    } catch {
      try {
        await pb.collection(PB_CONFIG).create({ ...this.toPbConfig(config) })
      } catch {
        /* sem backend: config local persistida */
      }
    }
  }

  private toPbConfig(c: Sop2027Config) {
    return {
      ano_planejamento: c.anoPlanejamento,
      peso_2023: c.pesosAnuais.y2023,
      peso_2024: c.pesosAnuais.y2024,
      peso_2025: c.pesosAnuais.y2025,
      peso_2026: c.pesosAnuais.y2026,
      metodo_default: c.metodo,
      fator_crescimento_organico: c.fatorCrescimentoOrganico,
      fator_ganho_participacao: c.fatorGanhoParticipacao,
      fator_expansao_mix: c.fatorExpansaoMix,
      fator_perdas_previstas: c.fatorPerdasPrevistas,
      preco_medio_ton_brl: c.precoMedioTonBRL,
      margem_media_percent: c.margemMediaPercent,
    }
  }

  /** Grid completo: base SAP/CRM + análise + potencial + meta + edição do gestor. */
  async getGrid(filters: Sop2027Filters, userRole: string, userId: string): Promise<SopGridRow[]> {
    this.loadOverrides()
    const config = await this.getConfig()
    if (!this.cacheBase) this.cacheBase = buildBaseHistorica()

    const rows: SopGridRow[] = []
    for (const base of this.cacheBase.values()) {
      const analise = buildAnalise(base)

      // overrides de classificação do gestor
      const clsOverride = this.overrides.classificacoes[base.clienteId]
      if (clsOverride) {
        analise.classificacao = clsOverride.classificacao
        analise.classificacaoEditada = true
        analise.justificativaGestor = clsOverride.justificativa
      }

      const potencialBase = buildPotencial(base)
      const potOverride = this.overrides.potenciais[base.clienteId]
      const potencial = potOverride ? buildPotencial(base, potOverride) : potencialBase

      // Cenários — motor determinístico (sop2027_cenarios.ts) — meta realista = metaIA
      const cenarios = calcularCenariosMeta(base, potencial, config, analise.classificacao)
      const conservadora = cenarios.conservador.meta
      const realista = cenarios.realista.meta
      const otimista = cenarios.otimista.meta
      const metaIA = realista
      const metaVendedorEditada = this.overrides.metas[base.clienteId]?.metaVendedor
      const metaAprovada = this.overrides.metas[base.clienteId]?.metaAprovada

      const total2026 = base.total2026 ?? 0
      const fator = 1 + (config.fatorCrescimentoOrganico - 1) / 3 // distribui crescimento
      const faturamentoPrevistoBRL =
        config.precoMedioTonBRL && config.precoMedioTonBRL > 0
          ? round2(realista * config.precoMedioTonBRL)
          : null
      const margemPrevistaBRL =
        faturamentoPrevistoBRL !== null
          ? round2(faturamentoPrevistoBRL * (config.margemMediaPercent / 100))
          : null

      rows.push({
        clienteId: base.clienteId,
        codigoSap: base.codigoSap,
        nomeCliente: base.nomeFantasia,
        grupoEconomico: base.grupoEconomico,
        vendedorId: base.vendedorId,
        vendedorNome: base.vendedorNome,
        representanteId: base.representanteId,
        representanteNome: base.representanteNome,
        regiao: base.regiao,
        faturamentoAnualBRL: base.faturamentoAnualBRL,
        classificacao: analise.classificacao,
        classificacaoEditada: analise.classificacaoEditada,
        justificativaGestor: analise.justificativaGestor,
        volumesAnuais: base.volumesAnuais,
        projetado2026: base.projetado2026,
        total2026: base.total2026,
        tendenciaLabel: analise.tendenciaLabel,
        tendenciaPercentAnual: analise.tendenciaPercentAnual,
        potencialTotalTons: potencial.potencialTotalTons,
        participacaoAtualPercent: potencial.participacaoAtualPercent,
        participacaoPretendidaPercent: potencial.participacaoPretendidaPercent,
        potencialCapturavelTons: potencial.potencialCapturavelTons,
        fontePotencial: potencial.fonte,
        nivelConfianca: potencial.nivelConfianca,
        metaConservadora: conservadora,
        metaRealista: realista,
        metaOtimista: otimista,
        metaIA,
        metaVendedor: metaVendedorEditada ?? null,
        metaAprovada: metaAprovada ?? null,
        statusAprovacao:
          metaAprovada != null
            ? 'aprovada'
            : metaVendedorEditada != null
              ? 'em_aprovacao'
              : 'pendente',
        crescimento2027x2026Percent:
          total2026 > 0 ? round2(((realista - total2026) / total2026) * 100) : null,
        incrementoTons: round2(realista - total2026),
        faturamentoPrevistoBRL,
        margemPrevistaBRL,
        memoria: cenarios.realista.memoria,
        memoriaCenarios: {
          conservador: cenarios.conservador.memoria,
          realista: cenarios.realista.memoria,
          otimista: cenarios.otimista.memoria,
        },
        analise,
        potencial,
        metaCompleta: {
          clienteId: base.clienteId,
          codigoSap: base.codigoSap,
          clienteNome: base.nomeFantasia,
          vendedorId: base.vendedorId,
          vendedorNome: base.vendedorNome,
          ano: 2027,
          metaConservadora: conservadora,
          metaRealista: realista,
          metaOtimista: otimista,
          metaIA,
          metodoBase: config.metodo === 'tendencia' ? 'tendencia' : 'ponderado',
          nivelConfianca: potencial.nivelConfianca,
          metaVendedor: metaVendedorEditada ?? null,
          justificativa: this.overrides.metas[base.clienteId]?.justificativa ?? null,
          metaAprovada: metaAprovada ?? null,
          statusAprovacao:
            metaAprovada != null
              ? 'aprovada'
              : metaVendedorEditada != null
                ? 'em_aprovacao'
                : 'pendente',
          crescimentoPercent:
            total2026 > 0 ? round2(((realista - total2026) / total2026) * 100) : null,
          incrementoTons: round2(realista - total2026),
          faturamentoPrevistoBRL,
          margemPrevistaBRL,
          updatedAt: this.overrides.metas[base.clienteId]?.updatedAt ?? null,
          updatedBy: this.overrides.metas[base.clienteId]?.updatedBy ?? null,
        },
        updatedAt: this.overrides.metas[base.clienteId]?.updatedAt ?? null,
        updatedBy: this.overrides.metas[base.clienteId]?.updatedBy ?? null,
      })
    }

    // RBAC: vendedor vê só a carteira dele; representante vê a do supervisor dele
    if (userRole === 'VENDEDOR' || userRole === 'vendedor') {
      return rows.filter((r) => r.vendedorId === userId)
    }
    if (userRole === 'REPRESENTANTE_EXTERNO' || userRole === 'representante_externo') {
      return rows.filter((r) => r.representanteId === userId)
    }

    // Filtros de tela (aplicados pós-RBAC)
    return this.applyFilters(rows, filters)
  }

  /** Filtros pós-RBAC: empresa, vendedor, representante, região, classificação, família. */
  applyFilters(rows: SopGridRow[], filters: Sop2027Filters): SopGridRow[] {
    let out = [...rows]
    if (filters.empresa && filters.empresa !== 'ALL')
      out = out.filter((r) => r.grupoEconomico === filters.empresa)
    if (filters.vendedorId && filters.vendedorId !== 'ALL')
      out = out.filter((r) => r.vendedorId === filters.vendedorId)
    if (filters.representanteId && filters.representanteId !== 'ALL')
      out = out.filter((r) => r.representanteId === filters.representanteId)
    if (filters.regiao && filters.regiao !== 'ALL')
      out = out.filter((r) => r.regiao === filters.regiao)
    if (filters.classificacao && filters.classificacao !== 'ALL')
      out = out.filter((r) => r.classificacao === filters.classificacao)
    if (filters.busca && filters.busca.trim()) {
      const q = filters.busca.trim().toLowerCase()
      out = out.filter(
        (r) =>
          r.nomeCliente.toLowerCase().includes(q) ||
          r.codigoSap.toLowerCase().includes(q) ||
          r.grupoEconomico.toLowerCase().includes(q),
      )
    }
    return out
  }

  /**
   * Salva meta editada pelo vendedor/gestor. Preserva sempre o valor original
   * da IA (metaIA) e registra justificativa + auditoria.
   */
  async saveMeta(input: {
    clienteId: string
    campo: 'metaVendedor' | 'metaAprovada'
    valor: number
    justificativa: string
    usuario: string
  }): Promise<void> {
    this.loadOverrides()
    const prev = this.overrides.metas[input.clienteId] || {}
    const valorAnterior = prev[input.campo] ?? null
    this.overrides.metas[input.clienteId] = {
      ...prev,
      [input.campo]: input.valor,
      justificativa: input.justificativa,
      updatedBy: input.usuario,
      updatedAt: new Date().toISOString(),
    }
    this.persistOverrides()

    try {
      const existing = await pb
        .collection(PB_META)
        .getFirstListItem(`cliente_id = "${input.clienteId}" && ano_planejamento = 2027`)
      await pb.collection(PB_META).update(existing.id, {
        cliente_id: input.clienteId,
        ano_planejamento: 2027,
        [input.campo === 'metaVendedor' ? 'meta_vendedor_tons' : 'meta_aprovada_tons']: input.valor,
        justificativa: input.justificativa,
        updated_by: input.usuario,
      })
    } catch {
      try {
        await pb.collection(PB_META).create({
          cliente_id: input.clienteId,
          ano_planejamento: 2027,
          [input.campo === 'metaVendedor' ? 'meta_vendedor_tons' : 'meta_aprovada_tons']:
            input.valor,
          justificativa: input.justificativa,
          updated_by: input.usuario,
        })
      } catch {
        /* offline/QAS: valor já persistido localmente */
      }
    }

    await this.audit({
      acao: 'salvar_meta',
      clienteId: input.clienteId,
      campo: input.campo,
      valorAnterior,
      valorNovo: input.valor,
      justificativa: input.justificativa,
      usuario: input.usuario,
    })
  }

  /** Reclassificação pelo gestor, com justificativa obrigatória + auditoria. */
  async saveClassificacao(input: {
    clienteId: string
    classificacao: SopClassificacao
    justificativa: string
    usuario: string
  }): Promise<void> {
    this.loadOverrides()
    const anterior = this.overrides.classificacoes[input.clienteId]?.classificacao ?? null
    this.overrides.classificacoes[input.clienteId] = {
      classificacao: input.classificacao,
      justificativa: input.justificativa,
      by: input.usuario,
      at: new Date().toISOString(),
    }
    this.persistOverrides()

    try {
      const existing = await pb
        .collection(PB_ANALISE)
        .getFirstListItem(`cliente_id = "${input.clienteId}" && ano_planejamento = 2027`)
      await pb.collection(PB_ANALISE).update(existing.id, {
        classificacao_gestor: input.classificacao,
        classificacao_justificativa: input.justificativa,
        classificacao_by: input.usuario,
      })
    } catch {
      try {
        await pb.collection(PB_ANALISE).create({
          cliente_id: input.clienteId,
          ano_planejamento: 2027,
          classificacao_gestor: input.classificacao,
          classificacao_justificativa: input.justificativa,
          classificacao_by: input.usuario,
        })
      } catch {
        /* offline/QAS */
      }
    }

    await this.audit({
      acao: 'reclassificar',
      clienteId: input.clienteId,
      campo: 'classificacao',
      valorAnterior: anterior,
      valorNovo: input.classificacao,
      justificativa: input.justificativa,
      usuario: input.usuario,
    })
  }

  async savePotencial(input: {
    clienteId: string
    potencialTotalTons: number
    participacaoPretendidaPercent: number
    nivelConfianca: SopPotencial['nivelConfianca']
    fonte: SopPotencial['fonte']
    usuario: string
  }): Promise<void> {
    this.loadOverrides()
    const anterior = this.overrides.potenciais[input.clienteId]?.potencialTotalTons ?? null
    this.overrides.potenciais[input.clienteId] = {
      potencialTotalTons: input.potencialTotalTons,
      participacaoPretendidaPercent: input.participacaoPretendidaPercent,
      nivelConfianca: input.nivelConfianca,
      fonte: input.fonte,
      updatedAt: new Date().toISOString(),
      updatedBy: input.usuario,
    }
    this.persistOverrides()

    try {
      const existing = await pb
        .collection(PB_POTENCIAL)
        .getFirstListItem(`cliente_id = "${input.clienteId}" && ano_planejamento = 2027`)
      await pb.collection(PB_POTENCIAL).update(existing.id, {
        potencial_total_tons: input.potencialTotalTons,
        participacao_pretendida_percent: input.participacaoPretendidaPercent,
        nivel_confianca: input.nivelConfianca,
        fonte: input.fonte,
        updated_by: input.usuario,
      })
    } catch {
      try {
        await pb.collection(PB_POTENCIAL).create({
          cliente_id: input.clienteId,
          ano_planejamento: 2027,
          potencial_total_tons: input.potencialTotalTons,
          participacao_pretendida_percent: input.participacaoPretendidaPercent,
          nivel_confianca: input.nivelConfianca,
          fonte: input.fonte,
          updated_by: input.usuario,
        })
      } catch {
        /* offline/QAS */
      }
    }

    await this.audit({
      acao: 'editar_potencial',
      clienteId: input.clienteId,
      campo: 'potencialTotalTons',
      valorAnterior: anterior,
      valorNovo: input.potencialTotalTons,
      usuario: input.usuario,
    })
  }

  /** KPIs do dashboard executivo — calculados do grid (dados reais). */
  calcularKpis(rows: SopGridRow[], config: Sop2027Config): SopDashboardKpis {
    const sumBy = (fn: (r: SopGridRow) => number | null) => round2(sum(rows.map((r) => fn(r) ?? 0)))

    const realizado2025 = sumBy((r) => r.volumesAnuais.y2025)
    const fechamento2026 = sumBy((r) => r.total2026)
    const meta2027 = sumBy((r) => r.metaAprovada ?? r.metaRealista)
    const crescimentoPrevistoPercent =
      fechamento2026 > 0 ? round2(((meta2027 - fechamento2026) / fechamento2026) * 100) : null
    const potencialTotal = sumBy((r) => r.potencialTotalTons)
    const potencialCapturavel = sumBy((r) => r.potencialCapturavelTons)

    const volumeAtualTotal = sumBy((r) => r.total2026)
    const participacaoMediaPonderada =
      potencialTotal > 0 ? round2((volumeAtualTotal / potencialTotal) * 100) : null

    const metasPendentes = rows.filter((r) => r.statusAprovacao === 'pendente').length

    const capacidadeOperacionalTons = config.capacidadeOperacionalTons ?? 0
    return {
      realizado2025,
      fechamento2026,
      meta2027,
      crescimentoPrevistoPercent,
      capacidadeOperacionalTons,
      potencialTotal,
      potencialCapturavel,
      participacaoMediaPonderada,
      faturamentoPrevistoBRL: round2(meta2027 * config.precoMedioTonBRL),
      margemPrevistaBRL: round2(
        meta2027 * config.precoMedioTonBRL * (config.margemMediaPercent / 100),
      ),
      volumeRecuperacaoTons: sumBy((r) =>
        ['Recuperação', 'Reativação'].includes(r.classificacao)
          ? r.metaRealista - (r.total2026 ?? 0)
          : 0,
      ),
      volumeNovosNegociosTons: sumBy((r) =>
        r.classificacao === 'Novos clientes' ? r.metaRealista : 0,
      ),
      volumeMixTons: sumBy((r) =>
        r.classificacao === 'Expansão' ? (r.potencialCapturavelTons ?? 0) : 0,
      ),
      volumeEmRiscoTons: sumBy((r) => (r.classificacao === 'Risco' ? (r.total2026 ?? 0) : 0)),
      metasPendentes,
      capacidadeDemandaPercent:
        capacidadeOperacionalTons > 0 ? round2((meta2027 / capacidadeOperacionalTons) * 100) : null,
    }
  }

  /** Exportação Excel (CSV com BOM, abre nativamente no Excel pt-BR). */
  exportToExcel(rows: SopGridRow[], metricMode: SopMetricMode, config?: Sop2027Config): string {
    const preco = config?.precoMedioTonBRL ?? DEFAULT_SOP2027_CONFIG.precoMedioTonBRL
    const v = (n: number | null, mode: SopMetricMode): string => {
      if (n === null || n === undefined) return '—'
      if (mode === 'brl')
        return round2(n * preco)
          .toFixed(2)
          .replace('.', ',')
      return round2(n).toFixed(2).replace('.', ',')
    }
    const header = [
      'Código SAP',
      'Cliente',
      'Grupo Econômico',
      'Vendedor',
      'Região',
      'Classificação',
      '2023 (t)',
      '2024 (t)',
      '2025 (t)',
      '2026 realizado (t)',
      '2026 projetado (t)',
      'Total 2026 (t)',
      'Tendência',
      'Potencial total (t)',
      'Participação atual (%)',
      'Potencial capturável',
      'Meta conservadora',
      'Meta realista',
      'Meta otimista',
      'Meta IA (t)',
      'Meta vendedor',
      'Meta aprovada',
      'Crescimento 2027×2026 (%)',
      'Incremento (t)',
      'Faturamento previsto',
      'Margem prevista',
      'Confiança',
      'Status aprovação',
      'Justificativa',
    ].join(';')
    const lines = rows.map((r) =>
      [
        r.codigoSap,
        r.nomeCliente,
        r.grupoEconomico,
        r.vendedorNome,
        r.regiao,
        r.classificacao,
        v(r.volumesAnuais.y2023, 't'),
        v(r.volumesAnuais.y2024, 't'),
        v(r.volumesAnuais.y2025, 't'),
        v(r.volumesAnuais.y2026, 't'),
        v(r.projetado2026, 't'),
        v(r.total2026, 't'),
        r.tendenciaLabel,
        v(r.potencialTotalTons, 't'),
        v(r.participacaoAtualPercent, 't'),
        v(r.potencialCapturavelTons, 't'),
        v(r.metaConservadora, metricMode),
        v(r.metaRealista, metricMode),
        v(r.metaOtimista, metricMode),
        v(r.metaIA, metricMode),
        v(r.metaVendedor, metricMode),
        v(r.metaAprovada, metricMode),
        v(r.crescimento2027x2026Percent, 't'),
        v(r.incrementoTons, metricMode),
        v(r.faturamentoPrevistoBRL, 'brl'),
        v(r.margemPrevistaBRL, 'brl'),
        r.nivelConfianca,
        r.statusAprovacao,
        r.justificativaGestor ?? '',
      ].join(';'),
    )
    return '\uFEFF' + [header, ...lines].join('\n')
  }
}

export const sop2027Service = new Sop2027Service()

/** Alias de compatibilidade — nome exato consumido por src/pages/PlanejamentoSop2027.tsx. */
export { sop2027Service as sop2027_service }
