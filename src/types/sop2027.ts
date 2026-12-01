// src/types/sop2027.ts
// Tipos do módulo "S&OP | Planejamento Comercial 2027" — CRM 360 CIAFAL.
// Fonte de verdade para REALIZADO: base SAP/CRM (mockClientes / mockProdutosCliente /
// mockNFsCliente em mockCommercialData). Nenhum valor é inventado: onde não há dado,
// o campo fica null e a UI mostra "—" com a explicação "Sem dados SAP no período".

export type SopClassificacao =
  | 'Expansão'
  | 'Crescimento orgânico'
  | 'Manutenção'
  | 'Recuperação'
  | 'Reativação'
  | 'Novos clientes'
  | 'Risco'

export const SOP_CLASSIFICACOES: SopClassificacao[] = [
  'Expansão',
  'Crescimento orgânico',
  'Manutenção',
  'Recuperação',
  'Reativação',
  'Novos clientes',
  'Risco',
]

export type SopMetricMode = 't' | 'brl'
export type SopConfianca = 'alta' | 'media' | 'baixa'
export type SopPotencialFonte = 'comprovada' | 'estimativa_comercial' | 'inferencia_ia'
export type SopStatusAprovacao = 'pendente' | 'em_aprovacao' | 'aprovada'
export type SopTendenciaLabel = 'alta' | 'estavel' | 'baixa' | 'queda' | 'sem-dados'

export interface Sop2027Config {
  anoPlanejamento: number
  /** Média ponderada do volume-base — pesos parametrizáveis (padrão 10/20/30/40). */
  pesosAnuais: { y2023: number; y2024: number; y2025: number; y2026: number }
  metodo: 'ponderado' | 'tendencia'
  /** Capacidade operacional disponível (t) — base do indicador Demanda × Capacidade. */
  capacidadeOperacionalTons?: number | null
  fatorCrescimentoOrganico: number // 1.03 = +3%
  fatorGanhoParticipacao: number // teto de ganho sobre o capturável (não multiplicador puro)
  fatorExpansaoMix: number // % sobre volume-base para Recuperação/Reativação
  fatorPerdasPrevistas: number // 0.97 = -3% quando classificação Risco
  precoMedioTonBRL: number // usado para converter t → R$ (sem dado de preço por t na fonte)
  margemMediaPercent: number // sem dado de margem real na integração atual
  updatedAt: string
  updatedBy: string
}

export interface SopBaseHistorica {
  clienteId: string
  codigoSap: string
  nomeFantasia: string
  grupoEconomico: string
  vendedorId: string
  vendedorNome: string
  representanteId: string
  representanteNome: string
  regiao: string
  volumesAnuais: {
    y2023: number | null
    y2024: number | null
    y2025: number | null
    y2026: number | null
  }
  projetado2026: number | null
  total2026: number | null
  faturamentoAnualBRL: {
    y2023: number | null
    y2024: number | null
    y2025: number | null
    y2026: number | null
  }
  precoMedioTonBRL: Record<number, number | null>
  precoMedioTonGeral: number | null
  frequenciaComprasAno: number | null
  ultimaCompraData: string | null
  volumeMedioMensalTons: number | null
  sazonalidadeMensal: number[] | null
  fonteRealizado: 'SAP_ECC_via_QLIK'
}

export interface SopMemoriaCalculoStep {
  label: string
  formula: string
  valor: number
  unidade: 't' | '%' | 'R$'
  detalhe?: string
}

/** Cenários 2027 derivados da meta realista (conservadora/realista/otimista). */
export interface SopCenariosResult {
  conservadora: number | null
  realista: number | null
  otimista: number | null
}

export interface SopMemoriaCenarios {
  conservador: SopMemoriaCalculoStep[]
  realista: SopMemoriaCalculoStep[]
  otimista: SopMemoriaCalculoStep[]
}

export interface SopProdutoAbandonado {
  codigo: string
  descricao: string
  ultimaCompra: string | null
}

export interface SopAnaliseCliente {
  clienteId: string
  codigoSap: string
  tendenciaPercentAnual: number | null
  tendenciaLabel: SopTendenciaLabel
  sazonalidadeMensal: number[] | null
  regularidadePercent: number | null
  produtosAbandonados: SopProdutoAbandonado[]
  dependenciaFamiliaPercent: number | null
  familiaPrincipal: string | null
  riscoPerda: 'baixo' | 'moderado' | 'alto' | 'critico' | 'indefinido'
  classificacao: SopClassificacao
  classificacaoEditada: boolean
  justificativaGestor: string | null
}

/** Snapshot completo e preservado da meta IA + proposta/aprovação humana. */
export interface SopMetaCompleta {
  clienteId: string
  codigoSap: string
  clienteNome: string
  vendedorId: string
  vendedorNome: string
  ano: number
  metaConservadora: number
  metaRealista: number
  metaOtimista: number
  /** Meta sugerida pela IA — NUNCA sobrescrita por edição humana. */
  metaIA: number
  metodoBase: 'ponderado' | 'tendencia'
  nivelConfianca: SopConfianca
  /** Proposta humana (editável — não afeta metaIA). */
  metaVendedor: number | null
  justificativa: string | null
  metaAprovada: number | null
  statusAprovacao: SopStatusAprovacao
  crescimentoPercent: number | null
  incrementoTons: number
  faturamentoPrevistoBRL: number | null
  margemPrevistaBRL: number | null
  updatedAt: string | null
  updatedBy: string | null
}

export interface SopMetaCliente {
  clienteId: string
  metaConservadora: number
  metaRealista: number
  metaOtimista: number
  /** Snapshot da meta IA na primeira geração — preservado. */
  metaIA: number
  /** Proposta humana. */
  metaVendedor: number | null
  /** Aprovação do gestor. */
  metaAprovada: number | null
  justificativa: string | null
  updatedAt: string | null
  updatedBy: string | null
}

export interface SopPotencial {
  clienteId: string
  potencialTotalTons: number | null
  participacaoAtualPercent: number | null
  participacaoPretendidaPercent: number | null
  potencialCapturavelTons: number | null
  nivelConfianca: SopConfianca
  fonte: SopPotencialFonte
  updatedAt: string
  updatedBy: string
}

export interface SopGridRow {
  clienteId: string
  codigoSap: string
  nomeCliente: string
  grupoEconomico: string
  vendedorId: string
  vendedorNome: string
  representanteId: string
  representanteNome: string
  regiao: string
  classificacao: SopClassificacao
  classificacaoEditada: boolean
  justificativaGestor: string | null
  volumesAnuais: SopBaseHistorica['volumesAnuais']
  /** Faturamento histórico por exercício (R$) — fonte SAP/QLIK, mesmo período de volumesAnuais. */
  faturamentoAnualBRL: SopBaseHistorica['faturamentoAnualBRL']
  projetado2026: number | null
  total2026: number | null
  tendenciaLabel: SopTendenciaLabel
  tendenciaPercentAnual: number | null
  potencialTotalTons: number | null
  participacaoAtualPercent: number | null
  participacaoPretendidaPercent: number | null
  potencialCapturavelTons: number | null
  fontePotencial: SopPotencialFonte
  nivelConfianca: SopConfianca
  metaConservadora: number
  metaRealista: number
  metaOtimista: number
  /** Meta sugerida pela IA — snapshot preservado mesmo após edição humana. */
  metaIA: number
  metaVendedor: number | null
  metaAprovada: number | null
  statusAprovacao: SopStatusAprovacao
  crescimento2027x2026Percent: number | null
  incrementoTons: number
  faturamentoPrevistoBRL: number | null
  margemPrevistaBRL: number | null
  memoria: SopMemoriaCalculoStep[]
  memoriaCenarios: SopMemoriaCenarios
  /** Snapshot completo da meta (IA preservada + proposta/aprovação). */
  metaCompleta: SopMetaCompleta
  analise: SopAnaliseCliente
  potencial: SopPotencial
  updatedAt: string | null
  updatedBy: string | null
}

export interface SopDashboardKpis {
  realizado2025: number
  fechamento2026: number
  meta2027: number
  crescimentoPrevistoPercent: number | null
  /** Capacidade operacional disponível (t) — base do indicador Demanda × Capacidade. */
  capacidadeOperacionalTons: number
  potencialTotal: number
  potencialCapturavel: number
  participacaoMediaPonderada: number | null
  faturamentoPrevistoBRL: number
  margemPrevistaBRL: number
  volumeRecuperacaoTons: number
  volumeNovosNegociosTons: number
  volumeMixTons: number
  volumeEmRiscoTons: number
  metasPendentes: number
  /** Demanda prevista (meta 2027) × capacidade (potencial total da carteira), em %. */
  capacidadeDemandaPercent: number | null
}

export interface Sop2027Filters {
  empresa: string
  vendedorId: string
  representanteId: string
  regiao: string
  classificacao: string
  statusAprovacao: string
  busca: string
  /** metadado de tela — total de linhas após filtros (não filtra). */
  _count?: number
}

export const EMPTY_SOP2027_FILTERS: Sop2027Filters = {
  empresa: 'ALL',
  vendedorId: 'ALL',
  representanteId: 'ALL',
  regiao: 'ALL',
  classificacao: 'ALL',
  statusAprovacao: 'ALL',
  busca: '',
}
