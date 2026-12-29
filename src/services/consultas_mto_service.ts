// Serviço do submódulo Consultas MTO — fatia 1.
// Criação via rota backend (código atômico CONS-MTO-AA/XXXX + motor de análise).

import pb from '@/lib/pocketbase/client'
import type {
  ConsultaMto,
  ConsultaMtoEntrada,
  EventoMto,
  ParametroMto,
} from '@/types/consultas_mto'

const BACKEND_BASE = (pb.baseUrl || '').replace(/\/$/, '')

function authHeaders(): Record<string, string> {
  const token = pb.authStore.token
  return token ? { Authorization: token } : {}
}

export const consultasMtoService = {
  /** Pré-visualiza o próximo código (não reserva). */
  async proximoCodigo(): Promise<string> {
    try {
      const res = await fetch(`${BACKEND_BASE}/backend/v1/consultas-mto/proximo-codigo`, {
        headers: authHeaders(),
      })
      if (!res.ok) throw new Error('rota indisponível')
      const json = await res.json()
      return json.codigo as string
    } catch {
      // Fallback: apenas para exibição antes de salvar (o código oficial é gerado no backend)
      const ano = String(new Date().getFullYear()).slice(-2)
      return `CONS-MTO-${ano}/????`
    }
  },

  /** Cria a consulta (código atômico + motor de análise no backend). */
  async criar(
    entrada: ConsultaMtoEntrada,
    opts?: { status?: string },
  ): Promise<{
    ok: boolean
    id?: string
    codigo?: string
    resultadoTecnico?: string
    resultadoResumo?: string
    quadro?: unknown[]
    erros?: string[]
  }> {
    if (!entrada.clienteNome?.trim()) return { ok: false, erros: ['Informe o cliente.'] }
    if (!entrada.produto) return { ok: false, erros: ['Informe o produto.'] }
    if (!entrada.dimensao1Mm || entrada.dimensao1Mm <= 0)
      return { ok: false, erros: ['Informe a Dimensão 1 (mm).'] }
    try {
      const res = await fetch(`${BACKEND_BASE}/backend/v1/consultas-mto`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ ...entrada, status: opts?.status || 'EM_ANALISE' }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        return { ok: false, erros: [json.message || 'Erro ao criar a consulta.'] }
      }
      return {
        ok: true,
        id: json.id,
        codigo: json.codigo,
        resultadoTecnico: json.resultadoTecnico,
        resultadoResumo: json.resultadoResumo,
        quadro: json.quadro,
      }
    } catch (e: any) {
      return { ok: false, erros: [e?.message || 'Erro inesperado ao criar a consulta.'] }
    }
  },

  async listar(filtro?: {
    cliente?: string
    produto?: string
    aco?: string
    resultadoTecnico?: string
    status?: string
    responsavelId?: string
    sort?: string
    limit?: number
  }): Promise<ConsultaMto[]> {
    const parts: string[] = []
    if (filtro?.cliente) parts.push(`cliente_nome ~ "${filtro.cliente}"`)
    if (filtro?.produto) parts.push(`produto = "${filtro.produto}"`)
    if (filtro?.aco) parts.push(`aco ~ "${filtro.aco}"`)
    if (filtro?.resultadoTecnico) parts.push(`resultado_tecnico = "${filtro.resultadoTecnico}"`)
    if (filtro?.status) parts.push(`status = "${filtro.status}"`)
    if (filtro?.responsavelId) parts.push(`responsavel_id = "${filtro.responsavelId}"`)
    try {
      const recs = await pb.collection('consultas_mto').getList(1, filtro?.limit || 200, {
        filter: parts.join(' && '),
        sort: filtro?.sort || '-created',
      })
      return recs.items.map(mapConsulta)
    } catch {
      return []
    }
  },

  async porId(id: string): Promise<ConsultaMto | null> {
    try {
      return mapConsulta(await pb.collection('consultas_mto').getOne(id))
    } catch {
      return null
    }
  },

  /** Reexecuta o motor de análise (POST rota backend). */
  async reanalisar(
    id: string,
  ): Promise<{ ok: boolean; resultadoTecnico?: string; quadro?: unknown[]; erros?: string[] }> {
    try {
      const res = await fetch(`${BACKEND_BASE}/backend/v1/consultas-mto/${id}/analise`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
      })
      const json = await res.json()
      if (!res.ok || !json.success) return { ok: false, erros: [json.message || 'Erro.'] }
      return {
        ok: true,
        resultadoTecnico: json.resultadoTecnico,
        quadro: json.quadro,
      }
    } catch (e: any) {
      return { ok: false, erros: [e?.message || 'Erro inesperado.'] }
    }
  },

  async eventos(consultaId: string, limit = 50): Promise<EventoMto[]> {
    try {
      const recs = await pb.collection('consultas_mto_eventos').getList(1, limit, {
        filter: `consulta_id = "${consultaId}"`,
        sort: '-created',
      })
      return recs.items.map((r) => ({
        id: r.id,
        consultaId: r.get('consulta_id') || '',
        codigo: r.get('codigo') || '',
        evento: r.get('evento') || '',
        detalhes: r.get('detalhes') || '',
        usuarioId: r.get('usuario_id') || '',
        usuarioNome: r.get('usuario_nome') || '',
        created: r.get('created') || '',
      }))
    } catch {
      return []
    }
  },

  /** Upload de XLSX/CSV de premissas → coleção consultas_mto_params (via rota backend). */
  async importarPremissas(
    arquivo: File,
    tabela: string,
    origem: string,
  ): Promise<{ ok: boolean; importados?: number; erros?: string[] }> {
    if (!arquivo) return { ok: false, erros: ['Selecione um arquivo XLSX/CSV.'] }
    try {
      // XLSX binário não é suportado no motor JSVM: exporte como CSV/TSV.
      // CSV/TSV (texto) é lido no cliente e enviado como conteúdo ao backend.
      const ehTexto = /\.(csv|tsv|txt)$/i.test(arquivo.name)
      if (!ehTexto) {
        return {
          ok: false,
          erros: [
            'Formato não suportado: exporte a planilha como CSV ou TSV (delimitador ; , ou tabulação) e tente novamente.',
          ],
        }
      }
      const conteudo = await arquivo.text()
      const res = await fetch(`${BACKEND_BASE}/backend/v1/consultas-mto/premissas/importar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        body: JSON.stringify({ tabela, origem, conteudo }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        return { ok: false, erros: [json.message || 'Erro ao importar premissas.'] }
      }
      return { ok: true, importados: json.importados || 0 }
    } catch (e: any) {
      return { ok: false, erros: [e?.message || 'Erro inesperado na importação.'] }
    }
  },

  async listarParametros(tabela?: string): Promise<ParametroMto[]> {
    const filter = tabela ? `tabela = "${tabela}"` : ''
    try {
      const recs = await pb
        .collection('consultas_mto_params')
        .getList(1, 500, { filter, sort: 'tabela,chave' })
      return recs.items.map((r) => ({
        id: r.id,
        tabela: r.get('tabela') || '',
        chave: r.get('chave') || '',
        descricao: r.get('descricao') || '',
        grupo: r.get('grupo') || '',
        dados: (r.get('dados') as Record<string, unknown>) || {},
        ativo: r.get('ativo') === true,
        origem: r.get('origem') || '',
      }))
    } catch {
      return []
    }
  },

  /** Ativação/desativação de parâmetro (manutenção simples). */
  async ativarParametro(id: string, ativo: boolean): Promise<boolean> {
    try {
      await pb.collection('consultas_mto_params').update(id, { ativo })
      return true
    } catch {
      return false
    }
  },
}

function mapConsulta(r: any): ConsultaMto {
  return {
    id: r.id,
    codigo: r.get('codigo') || '',
    clienteId: r.get('cliente_id') || '',
    clienteNome: r.get('cliente_nome') || '',
    clienteCodigoSap: r.get('cliente_codigo_sap') || '',
    clienteCnpj: r.get('cliente_cnpj') || '',
    representante: r.get('representante') || '',
    responsavelId: r.get('responsavel_id') || '',
    responsavelNome: r.get('responsavel_nome') || '',
    oportunidadeId: r.get('oportunidade_id') || '',
    numPecas: r.get('num_pecas') || 0,
    demandaMensalT: r.get('demanda_mensal_t') || 0,
    anexos: r.get('anexos') || '',
    observacoes: r.get('observacoes') || '',
    produto: (r.get('produto') || 'REDONDO') as ConsultaMto['produto'],
    canto: (r.get('canto') || '') as ConsultaMto['canto'],
    conformeCnf: r.get('conforme_cnf') === true,
    dimensao1Mm: r.get('dimensao1_mm') || 0,
    dimensao2Mm: r.get('dimensao2_mm') || 0,
    comprimentoSolicitadoMm: r.get('comprimento_solicitado_mm') || 0,
    toleranciaComprimentoPos: r.get('tolerancia_comprimento_pos') || 0,
    toleranciaComprimentoNeg: r.get('tolerancia_comprimento_neg') || 0,
    aco: r.get('aco') || '',
    aplicacao: (r.get('aplicacao') || 'NAO_INFORMADA') as ConsultaMto['aplicacao'],
    requisitosAlemCnf: (r.get('requisitos_alem_cnf') || 'NAO') as ConsultaMto['requisitosAlemCnf'],
    eaVigente: r.get('ea_vigente') === true,
    eaId: r.get('ea_id') || '',
    pecaUsoFinal: r.get('peca_uso_final') || '',
    mpDisponivel: (r.get('mp_disponivel') || 'PENDENTE_PCP') as ConsultaMto['mpDisponivel'],
    status: (r.get('status') || 'EM_ANALISE') as ConsultaMto['status'],
    resultadoTecnico: r.get('resultado_tecnico') || '',
    resultadoResumo: r.get('resultado_resumo') || '',
    quadro: (r.get('quadro') as ConsultaMto['quadro']) || [],
    created: r.get('created') || '',
    updated: r.get('updated') || '',
  }
}
