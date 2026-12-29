// src/types/reservas.ts
// Tipos do submódulo Gestão de Reservas (Suprimentos) — fatia 1.
// A integração SAP ECC (BAPIs MB21/MB22/MB23/MB25/MB26/MIGO/MBVR) não existe nesta
// plataforma: reservas não integradas usam identificação interna do HUB (prefixo HUB-).

export type ReservaStatus =
  | 'RASCUNHO'
  | 'AGUARDANDO_INTEGRACAO_SAP'
  | 'CRIADA_NO_SAP'
  | 'EM_SEPARACAO'
  | 'PARCIALMENTE_ATENDIDA'
  | 'DISPONIVEL_RETIRADA'
  | 'ATENDIDA'
  | 'CANCELADA'
  | 'RECUSADA'
  | 'AGUARDANDO_APROVACAO'

export type ReservaPrioridade = 'BAIXA' | 'NORMAL' | 'ALTA' | 'URGENTE'

export type IntegracaoSapStatus = 'PENDENTE' | 'ERRO' | 'OK'

export interface ReservaCabecalho {
  id: string
  /** Identificação interna do HUB — nunca um número SAP fictício. */
  numeroHub: string
  /** Vazio até integração SAP real (não implementada). */
  numeroSap: string
  status: ReservaStatus
  prioridade: ReservaPrioridade
  requisitanteId: string
  requisitanteNome: string
  requisitanteDepartamento: string
  criadoPorId: string
  criadoPorNome: string
  empresa: string
  centro: string
  deposito: string
  centroCusto: string
  ordem: string
  tipoMovimento: string
  dataSolicitacao: string
  dataNecessidade: string
  justificativa: string
  observacoes: string
  integracaoSapStatus: IntegracaoSapStatus
  integracaoSapMensagem: string
  canceladoPor: string
  canceladoEm: string
  cancelamentoMotivo: string
  alteracaoSolicitadaPor: string
  alteracaoSolicitadaEm: string
  criadoEm: string
  atualizadoEm: string
}

export interface ReservaItem {
  id: string
  reservaId: string
  numeroItem: number
  materialCodigo: string
  materialDescricao: string
  unidade: string
  quantidade: number
  quantidadeAtendida: number
  deposito: string
  dataNecessidade: string
  centroCusto: string
  destinatario: string
  observacao: string
}

export interface CatalogoEstoqueDeposito {
  deposito: string
  quantidade: number
}

/** Catálogo LOCAL do HUB (não é o catálogo SAP). */
export interface CatalogoMaterial {
  id: string
  codigo: string
  descricao: string
  tipo: string
  unidade: string
  grupoMateria: string
  estoqueDepositos: CatalogoEstoqueDeposito[]
  estoqueTotal: number
}

export interface ReservaFiltros {
  status?: string[]
  empresa?: string
  centro?: string
  deposito?: string
  departamento?: string
  /** Nome (ou parte do nome) do requisitante — busca por contenção. */
  requisitante?: string
  requisitanteId?: string
  tipoMovimento?: string
  prioridade?: string
  material?: string
  dataDe?: string
  dataAte?: string
  /** Perfis: requisitante vê somente as próprias reservas (tela Minhas Reservas). */
  somenteMinhas?: boolean
  usuarioId?: string
}

export interface ReservasCardContagem {
  chave: string
  label: string
  quantidade: number
}

export interface ReservasParametros {
  tiposMovimento: Array<{ codigo: string; descricao: string }>
  empresaPadrao: string
  centros: Array<{ codigo: string; descricao: string }>
  depositos: Array<{ codigo: string; descricao: string }>
  integracaoSapStatus: string
}

export interface ReservaAcaoResultado {
  ok: boolean
  reservaId?: string
  numeroHub?: string
  erros?: string[]
}

export interface EvolucaoPonto {
  data: string
  quantidade: number
}

export interface DepartamentoContagem {
  departamento: string
  quantidade: number
}
