// Tipos do submódulo Consultas MTO (Make to Order) — fatia 1.

export type ProdutoMto = 'REDONDO' | 'QUADRADO' | 'BARRA_CHATA' | 'CANTONEIRA'
export type CantoMto = 'RETO' | 'ARREDONDADO' | 'LIVRE'
export type RequisitoAlemCnf = 'NAO' | 'SIM' | 'NAO_SEI'
export type MpDisponivel = 'SIM' | 'NAO' | 'PENDENTE_PCP'
export type AplicacaoMto =
  | 'SERRALHERIA'
  | 'ESTRUTURAL'
  | 'ELETROFERRAGEM'
  | 'USINAGEM'
  | 'TREFILACAO'
  | 'FORJARIA'
  | 'ESTAMPAGEM'
  | 'REVENDA'
  | 'NAO_INFORMADA'

export type ResultadoCriterioMto =
  | 'OK'
  | 'ATENCAO'
  | 'FORA'
  | 'PENDENTE'
  | 'NA'
  | 'VIABILIDADE_DE_PRODUCAO'
  | 'DE_ACORDO'

export type ResultadoTecnicoMto = 'INCOMPLETO' | 'VERDE' | 'AMARELO' | 'VERMELHO'

export type StatusWorkflowMto =
  | 'RASCUNHO'
  | 'EM_ANALISE'
  | 'APROVADA'
  | 'REPROVADA'
  | 'EM_DESENVOLVIMENTO'

export interface LinhaQuadroMto {
  criterio: string
  situacao: string
  resultado: ResultadoCriterioMto
  oQueFazer: string
  setorResponsavel: string
  deAcordo: string
  aprovador: string
  dataAprovacao: string
}

export interface ConsultaMtoEntrada {
  clienteId?: string
  clienteNome: string
  clienteCodigoSap?: string
  clienteCnpj?: string
  representante?: string
  responsavelId: string
  responsavelNome: string
  oportunidadeId?: string
  numPecas?: number
  demandaMensalT?: number
  anexos?: string
  observacoes?: string
  produto: ProdutoMto
  canto?: CantoMto
  conformeCnf: boolean
  dimensao1Mm?: number
  dimensao2Mm?: number
  comprimentoSolicitadoMm?: number
  toleranciaComprimentoPos?: number
  toleranciaComprimentoNeg?: number
  aco?: string
  aplicacao?: AplicacaoMto
  requisitosAlemCnf?: RequisitoAlemCnf
  eaVigente?: boolean
  eaId?: string
  pecaUsoFinal?: string
  mpDisponivel?: MpDisponivel
}

export interface ConsultaMto extends ConsultaMtoEntrada {
  id: string
  codigo: string
  status: StatusWorkflowMto
  resultadoTecnico: ResultadoTecnicoMto | ''
  resultadoResumo: string
  quadro: LinhaQuadroMto[]
  created: string
  updated: string
}

/** Tabela de premissas importada (uma linha por registro). */
export interface ParametroMto {
  id: string
  tabela: string
  chave: string
  descricao: string
  grupo: string
  dados: Record<string, unknown>
  ativo: boolean
  origem: string
}

export interface EventoMto {
  id: string
  consultaId: string
  codigo: string
  evento: string
  detalhes: string
  usuarioId: string
  usuarioNome: string
  created: string
}

export const CONSULTAS_MTO_TABELAS_PARAM = [
  { id: 'PRODUTOS', nome: 'Catálogo de produtos (L1)' },
  { id: 'ACOS', nome: 'Aços / graus' },
  { id: 'TARUGOS', nome: 'Tarugos (MP)' },
  { id: 'COMPRIMENTOS_L2', nome: 'Comprimentos padrão (L2)' },
  { id: 'TOLERANCIAS', nome: 'Tolerâncias' },
  { id: 'CAMPANHAS_MINIMAS', nome: 'Campanhas mínimas' },
  { id: 'APLICACOES', nome: 'Aplicações' },
  { id: 'COMPOSICAO_QUIMICA', nome: 'Composição química' },
  { id: 'OUTROS', nome: 'Outros' },
] as const
