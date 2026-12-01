/**
 * S&OP | Planejamento Comercial — tipos da fatia DINÂMICA (ano + versão).
 *
 * Fonte de verdade dos nomes de campo do grid/dashboards desta fatia.
 * Nenhum ano é fixo nas regras: os anos vêm da seleção do cabeçalho
 * (SopSelecaoPlanejamento) e dos parâmetros por exercício (SopAnoParametro).
 * Compatível com SopGridRow de '@/types/sop2027' (chaves volumesAnuais.yAAAA).
 */

import type { SopGridRow, SopStatusAprovacao } from '@/types/sop2027'

// ------------------------------------------------------------------
// Seleção geral do planejamento (cabeçalho)
// ------------------------------------------------------------------
export interface SopSelecaoPlanejamento {
  /** Exercício sendo planejado (default 2027). */
  anoPlanejamento: number
  /** Primeiro exercício do histórico (default 2023). */
  historicoInicio: number
  /** Último exercício do histórico — pode ser o em andamento (default 2026). */
  historicoFim: number
  /** Empresa (grupo econômico) ou 'ALL'. */
  empresa: string
  /** Versão do planejamento (1 = vigente). */
  versao: number
}

export const DEFAULT_SOP_SELECAO: SopSelecaoPlanejamento = {
  anoPlanejamento: 2027,
  historicoInicio: 2023,
  historicoFim: 2026,
  empresa: 'ALL',
  versao: 1,
}

// ------------------------------------------------------------------
// Parâmetros por exercício (aba Parâmetros)
// ------------------------------------------------------------------
export type SopTratamentoIncompleto = 'anualizar' | 'considerar_realizado' | 'ignorar'
export type SopTratamentoExtraordinarias = 'incluir' | 'excluir'
export type SopTratamentoInativos = 'incluir' | 'excluir'

export interface SopAnoParametro {
  ano: number
  /** Peso do exercício na média histórica, em % (soma deve fechar 100%). */
  pesoPercent: number
  /** Incluir/excluir o exercício da construção das metas. */
  considerar: boolean
  /** Crescimento de referência (%) aplicado sobre o exercício. */
  crescimentoReferenciaPercent: number
  tratamentoIncompleto: SopTratamentoIncompleto
  tratamentoExtraordinarias: SopTratamentoExtraordinarias
  tratamentoInativos: SopTratamentoInativos
}

export type SopMetodoCalculo =
  | 'media_simples'
  | 'media_ponderada'
  | 'tendencia'
  | 'ultimo_exercicio'
  | 'combinado_potencial'

export const SOP_METODOS: { id: SopMetodoCalculo; label: string; descricao: string }[] = [
  {
    id: 'media_simples',
    label: 'Média histórica simples',
    descricao: 'Média aritmética dos exercícios considerados.',
  },
  {
    id: 'media_ponderada',
    label: 'Média histórica ponderada',
    descricao: 'Média ponderada pelos pesos configurados por exercício (soma 100%).',
  },
  {
    id: 'tendencia',
    label: 'Tendência de crescimento',
    descricao: 'Regressão linear sobre os exercícios considerados, projetada ao ano planejado.',
  },
  {
    id: 'ultimo_exercicio',
    label: 'Último exercício realizado/projetado',
    descricao: 'Base = fechamento do último exercício do histórico.',
  },
  {
    id: 'combinado_potencial',
    label: 'Análise combinada com potencial',
    descricao: 'Média ponderada conciliada com o potencial de compra da carteira.',
  },
]

export interface SopConfigDinamica {
  anoPlanejamento: number
  versao: number
  historicoInicio: number
  historicoFim: number
  empresa: string
  /** Um item por exercício do histórico selecionado. */
  anos: SopAnoParametro[]
  metodo: SopMetodoCalculo
  precoMedioTonBRL: number
  margemMediaPercent: number
  updatedAt?: string
  updatedBy?: string
}

// ------------------------------------------------------------------
// Versões do planejamento
// ------------------------------------------------------------------
export interface SopVersaoPlanejamento {
  ano: number
  versao: number
  status: 'RASCUNHO' | 'ATIVA' | 'ARQUIVADA'
  empresa: string
  criadoPor: string | null
  criadoEm: string | null
}

// ------------------------------------------------------------------
// Filtros da aba Meta Representante (dimensões distintas: representante ≠ vendedor)
// ------------------------------------------------------------------
export interface SopRepresentanteFiltros {
  empresa: string
  representanteId: string
  vendedorId: string
  supervisor: string
  regiao: string
  estado: string
  grupoEconomico: string
  clienteId: string
  familia: string
  linhaProducao: string
  classificacao: string
  cenario: string
  statusAprovacao: string
  busca: string
}

export const EMPTY_SOP_REPRESENTANTE_FILTROS: SopRepresentanteFiltros = {
  empresa: 'ALL',
  representanteId: 'ALL',
  vendedorId: 'ALL',
  supervisor: 'ALL',
  regiao: 'ALL',
  estado: 'ALL',
  grupoEconomico: 'ALL',
  clienteId: 'ALL',
  familia: 'ALL',
  linhaProducao: 'ALL',
  classificacao: 'ALL',
  cenario: 'ALL',
  statusAprovacao: 'ALL',
  busca: '',
}

// ------------------------------------------------------------------
// Grid analítico dinâmico (linha por cliente, colunas por exercício)
// ------------------------------------------------------------------
export type SopDestaque = 'positivo' | 'negativo' | 'neutro' | 'oportunidade' | 'alerta'

export interface SopGridRowDinamico extends SopGridRow {
  /** Uma entrada por exercício selecionado, em ordem cronológica. */
  volumesPorAno: { ano: number; volume: number | null }[]
  /** Volume-base conforme o método configurado (média/tendência/último). */
  mediaHistoricaAnual: number | null
  mediaMensal: number | null
  /** Fechamento (realizado+projetado) do último exercício do histórico. */
  ultimoExercicio: number | null
  metaSugerida: number | null
  metaProposta: number | null
  metaAprovada: number | null
  /** Meta vigente = aprovada ?? proposta ?? sugerida. */
  metaVigente: number | null
  rotuloCrescimento: string | null
  crescimentoPrevistoPercent: number | null
  incrementoTons: number | null
  faturamentoHistoricoBRL: number | null
  faturamentoPrevistoBRL: number | null
  /** Memórias de cálculo (referência dinâmica ao período selecionado). */
  memoriaBase: string
  memoriaMeta: string
}

export interface SopRepresentanteVolumeAno {
  ano: number
  /** Volume realizado/projetado consolidado do exercício (t) — null se sem dado. */
  volume: number | null
}

export interface SopRepresentanteLinha {
  representanteId: string
  /** 'Carteira sem representante' para clientes sem representante vinculado. */
  representanteNome: string
  regiao: string
  clientesCount: number
  clientesAtivos: number
  clientesInativos: number
  volumesPorAno: SopRepresentanteVolumeAno[]
  mediaHistoricaAnual: number | null
  mediaMensal: number | null
  ultimoExercicio: number | null
  potencialCarteira: number | null
  metaConservadora: number | null
  metaRealista: number | null
  metaOtimista: number | null
  metaSugerida: number | null
  metaProposta: number | null
  metaAprovada: number | null
  aumentoPrevistoTons: number | null
  crescimentoPrevistoPercent: number | null
  /** Rótulo quando o % não se aplica: 'Novo negócio' | 'Reativação' | 'Informação insuficiente'. */
  rotuloCrescimento: string | null
  faturamentoHistoricoBRL: number | null
  faturamentoPrevistoBRL: number | null
  aumentoFaturamentoBRL: number | null
  crescimentoFaturamentoPercent: number | null
  representatividadeHistoricaPercent: number | null
  representatividadeProjetadaPercent: number | null
  variacaoParticipacaoPP: number | null
  statusAprovacao: SopStatusAprovacao
  destaque: SopDestaque
  /** Drill-down: clientes da carteira do representante. */
  clientes: SopGridRow[]
}

export interface SopRepresentanteTotal {
  volumesPorAno: SopRepresentanteVolumeAno[]
  mediaHistoricaAnual: number | null
  ultimoExercicio: number | null
  potencialCarteira: number | null
  metaConservadora: number | null
  metaRealista: number | null
  metaOtimista: number | null
  metaSugerida: number | null
  metaProposta: number | null
  metaAprovada: number | null
  aumentoPrevistoTons: number | null
  crescimentoPrevistoPercent: number | null
  faturamentoHistoricoBRL: number | null
  faturamentoPrevistoBRL: number | null
  aumentoFaturamentoBRL: number | null
  crescimentoFaturamentoPercent: number | null
}

// ------------------------------------------------------------------
// KPIs do dashboard Meta Representante (item 4.1 — todos respeitam filtros)
// ------------------------------------------------------------------
export interface SopRepresentanteKpis {
  totalRepresentantes: number
  totalClientesAtivos: number
  mediaAnualHistorica: number | null
  volumeUltimoExercicio: number | null
  metaTotalExercicio: number | null
  incrementoPrevistoTons: number | null
  crescimentoPrevistoPercent: number | null
  faturamentoPrevistoBRL: number | null
  aumentoFaturamentoBRL: number | null
  representantesPendentes: number
}
