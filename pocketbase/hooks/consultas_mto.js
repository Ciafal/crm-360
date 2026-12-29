/// <reference path="../pb_data/types.d.ts" />
//
// Consultas MTO — rotas backend (fatia 1):
//   POST /backend/v1/consultas-mto           — cria consulta com código atômico CONS-MTO-AA/XXXX
//   GET  /backend/v1/consultas-mto/proximo-codigo — pré-visualiza o próximo código (sem reservar)
//   POST /backend/v1/consultas-mto/:id/analise — reexecuta o motor de análise técnica
//
// O código é gerado com transação/lock no PocketBase (runInTransaction), reiniciando
// a cada ano (CONS-MTO-AA/0001). O motor de análise técnica é determinístico e lê
// os parâmetros do banco (coleção consultas_mto_params) — nunca valores fixos aqui,
// exceto os defaults oficiais do MANUAL PDF (CNF PGQ 8.2.001), seeds em 0083.

const L1_DEFAULT = {
  // Regras dimensionais L1 do manual do Filtro de Consultas (CNF PGQ 8.2.001)
  REDONDO: { min: 9.53, max: 76.2 },
  QUADRADO: { min: 12.7, max: 50.8 },
  BARRA_CHATA_D1: { min: 18.0, max: 101.6 },
  BARRA_CHATA_D2: { min: 3.18, max: 25.4 },
  CANTONEIRA_D1: { min: 19.05, max: 50.8 },
  CANTONEIRA_D2: { min: 3.18, max: 6.35 },
  BARRA_CHATA_AREA_MIN: 84.375,
  BARRA_CHATA_AREA_MAX: 1935.48,
  // Regra especial do manual: espessura 7,94 mm só com largura ≥ 25,40 mm
  BARRA_CHATA_ESPESSURA_ESPECIAL: 7.94,
  BARRA_CHATA_LARGURA_MIN_ESPECIAL: 25.4,
  PRAZO_REFERENCIA_DIAS_UTEIS: 3,
}

const CNF_PGQ = 'PGQ 8.2.001 — Condição Normal de Fornecimento'

function proximoCodigo(app) {
  const ano = String(new Date().getFullYear()).slice(-2)
  let seq = 0
  $app.runInTransaction(() => {
    let rec = null
    try {
      rec = $app.findFirstRecordByFilter('consultas_mto_seq', "ano = '" + ano + "'")
    } catch (_) {
      rec = null
    }
    if (rec) {
      seq = rec.getInt('sequencial') + 1
      rec.set('sequencial', seq)
      $app.save(rec)
    } else {
      const col = $app.findCollectionByNameOrId('consultas_mto_seq')
      rec = new Record(col)
      rec.set('ano', ano)
      rec.set('sequencial', 1)
      $app.save(rec)
      seq = 1
    }
  })
  return 'CONS-MTO-' + ano + '/' + String(seq).padStart(4, '0')
}

function param(app, tabela, chave) {
  try {
    const rec = $app.findFirstRecordByFilter(
      'consultas_mto_params',
      "tabela = '" + tabela + "' && chave = '" + chave + "' && ativo = true",
    )
    return rec.get('dados') || null
  } catch (_) {
    return null
  }
}

function paramsTabela(app, tabela) {
  try {
    const recs = $app.findRecordsByFilter(
      'consultas_mto_params',
      "tabela = '" + tabela + "' && ativo = true",
      '-created',
      500,
      0,
    )
    return recs.map((r) => ({
      chave: r.getString('chave'),
      descricao: r.getString('descricao'),
      grupo: r.getString('grupo'),
      dados: r.get('dados') || {},
    }))
  } catch (_) {
    return []
  }
}

function linha(criterio, situacao, resultado, oQueFazer, setor) {
  return {
    criterio,
    situacao,
    resultado,
    oQueFazer,
    setorResponsavel: setor,
    deAcordo: '',
    aprovador: '',
    dataAprovacao: '',
  }
}

// -------------------------------------------------------------------------
// Motor de análise técnica — 9 critérios do Filtro de Consultas
// -------------------------------------------------------------------------
function analisar(app, d) {
  const quadro = []
  const produto = String(d.produto || '').toUpperCase()
  const d1 = Number(d.dimensao1Mm) || 0
  const d2 = Number(d.dimensao2Mm) || 0
  const compr = Number(d.comprimentoSolicitadoMm) || 0
  const tolPos = Number(d.toleranciaComprimentoPos) || 0
  const tolNeg = Number(d.toleranciaComprimentoNeg) || 0
  const aco = String(d.aco || '').trim()
  const aplicacao = String(d.aplicacao || '').toUpperCase()

  // Parâmetros do banco (importados pela tela de premissas)
  const prodL1 = param(app, 'PRODUTOS', produto) || {}
  const acosTabela = paramsTabela(app, 'ACOS')
  const comprimentosL2 = paramsTabela(app, 'COMPRIMENTOS_L2')
  const aplicacoesTab = paramsTabela(app, 'APLICACOES')
  const acoInfo = acosTabela.find((a) => a.chave === aco) || null

  // ---------- 1. Dimensional ----------
  let faixa = null
  if (produto === 'REDONDO' && prodL1.min === undefined) faixa = L1_DEFAULT.REDONDO
  if (produto === 'QUADRADO' && prodL1.min === undefined) faixa = L1_DEFAULT.QUADRADO
  if (produto === 'BARRA_CHATA' && prodL1.min === undefined) faixa = L1_DEFAULT.BARRA_CHATA_D1
  if (produto === 'CANTONEIRA' && prodL1.min === undefined) faixa = L1_DEFAULT.CANTONEIRA_D1

  if (!produto || !d1) {
    quadro.push(
      linha(
        '1. Dimensional',
        'Dimensão não informada.',
        'PENDENTE',
        'Informar a dimensão principal do produto (L1).',
        'Comercial',
      ),
    )
  } else if (faixa) {
    const dentro = d1 >= faixa.min && d1 <= faixa.max
    let extra = ''
    if (produto === 'BARRA_CHATA') {
      const area = d1 * d2
      if (area < L1_DEFAULT.BARRA_CHATA_AREA_MIN || area > L1_DEFAULT.BARRA_CHATA_AREA_MAX) {
        extra =
          ' Área da seção ' +
          area.toFixed(2) +
          ' mm² fora da faixa L1 (' +
          L1_DEFAULT.BARRA_CHATA_AREA_MIN +
          '–' +
          L1_DEFAULT.BARRA_CHATA_AREA_MAX +
          ' mm²).'
      }
      if (
        d2 === L1_DEFAULT.BARRA_CHATA_ESPESSURA_ESPECIAL &&
        d1 < L1_DEFAULT.BARRA_CHATA_LARGURA_MIN_ESPECIAL
      ) {
        extra += ' Espessura 7,94 mm requer largura ≥ 25,40 mm (regra especial do manual).'
      }
    }
    quadro.push(
      linha(
        '1. Dimensional',
        dentro && !extra
          ? 'Dentro da faixa L1 do manual.'
          : 'Fora da faixa L1 ou regra especial violada.' + extra,
        dentro && !extra ? 'OK' : 'FORA',
        dentro && !extra
          ? 'Prosseguir.'
          : 'Avaliar ajuste dimensional ou condição especial de fornecimento.',
        'Engenharia / Qualidade',
      ),
    )
  } else {
    quadro.push(
      linha(
        '1. Dimensional',
        'Produto sem faixa L1 cadastrada nas premissas.',
        'PENDENTE',
        'Importar faixa L1 do produto em Parâmetros e Premissas Técnicas.',
        'Qualidade',
      ),
    )
  }

  // ---------- 2. Comprimento ----------
  if (!compr) {
    quadro.push(
      linha(
        '2. Comprimento',
        'Comprimento não informado.',
        'PENDENTE',
        'Informar o comprimento solicitado.',
        'Comercial',
      ),
    )
  } else {
    const l2 = comprimentosL2.find(
      (c) => Math.abs(Number(c.dados.mm || c.dados.comprimento_mm || 0) - compr) < 0.01,
    )
    quadro.push(
      linha(
        '2. Comprimento',
        l2 ? 'Dentro dos comprimentos padrão (L2).' : 'Fora dos comprimentos padrão (L2).',
        l2 ? 'OK' : 'ATENCAO',
        l2 ? 'Prosseguir.' : 'Confirmar viabilidade de produção com o PCP.',
        'PCP',
      ),
    )
  }

  // ---------- 3. Tolerância de comprimento ----------
  if (!compr || (!tolPos && !tolNeg)) {
    quadro.push(
      linha(
        '3. Tolerância de comprimento',
        'Tolerância não informada.',
        'PENDENTE',
        'Informar tolerâncias +/− do comprimento.',
        'Comercial',
      ),
    )
  } else {
    const cnf = d.conformeCnf
    quadro.push(
      linha(
        '3. Tolerância de comprimento',
        cnf ? 'Conforme CNF — padrões PGQ 8.2.001 aplicados.' : 'Diferente da CNF.',
        cnf ? 'OK' : 'ATENCAO',
        cnf ? 'Prosseguir.' : 'Validar tolerância com Qualidade.',
        'Qualidade',
      ),
    )
  }

  // ---------- 4. Aço / disponibilidade de MP ----------
  if (!aco) {
    quadro.push(
      linha(
        '4. Aço / disponibilidade de MP',
        'Aço não informado.',
        'PENDENTE',
        'Informar o aço/grau solicitado.',
        'Comercial',
      ),
    )
  } else if (!acoInfo) {
    quadro.push(
      linha(
        '4. Aço / disponibilidade de MP',
        'Aço fora do catálogo de premissas.',
        'PENDENTE',
        'Importar aço em Parâmetros e Premissas Técnicas ou escolher aço cadastrado.',
        'PCP / Suprimentos',
      ),
    )
  } else {
    const disponivel = String(
      acoInfo.dados.disponivel || acoInfo.dados.mp_disponivel || '',
    ).toLowerCase()
    const fora = disponivel === 'nao' || disponivel === 'false'
    quadro.push(
      linha(
        '4. Aço / disponibilidade de MP',
        fora ? 'Aço sem MP disponível.' : 'Aço com MP disponível.',
        fora ? 'FORA' : 'OK',
        fora ? 'Avaliar aço alternativo com o cliente.' : 'Prosseguir.',
        'PCP / Suprimentos',
      ),
    )
  }

  // ---------- 5. Qualidade superficial ----------
  quadro.push(
    linha(
      '5. Qualidade superficial',
      d.conformeCnf ? 'Conforme CNF — padrões PGQ 8.2.001.' : 'Requisitos especiais declarados.',
      d.conformeCnf ? 'OK' : 'ATENCAO',
      d.conformeCnf ? 'Prosseguir.' : 'Registrar requisito e validar com Qualidade.',
      'Qualidade',
    ),
  )

  // ---------- 6. Aplicação ----------
  if (!aplicacao || aplicacao === 'NAO_INFORMADA') {
    quadro.push(
      linha(
        '6. Aplicação',
        'Aplicação não informada.',
        'PENDENTE',
        'Informar a aplicação da peça.',
        'Comercial',
      ),
    )
  } else {
    const aplicInfo = aplicacoesTab.find((a) => a.chave === aplicacao)
    const compativelCnf = d.conformeCnf
      ? aplicInfo
        ? aplicInfo.dados.compativel_cnf !== false
        : true
      : true
    quadro.push(
      linha(
        '6. Aplicação',
        compativelCnf ? 'Aplicação compatível com a CNF.' : 'Aplicação incompatível com a CNF.',
        compativelCnf ? 'OK' : 'ATENCAO',
        compativelCnf ? 'Prosseguir.' : 'Revisar aplicação ou condição especial.',
        'Engenharia',
      ),
    )
  }

  // ---------- 7. Requisitos além da CNF ----------
  const req = String(d.requisitosAlemCnf || 'NAO').toUpperCase()
  quadro.push(
    linha(
      '7. Requisitos além da CNF',
      req === 'SIM'
        ? 'Requisitos além da CNF declarados.'
        : req === 'NAO_SEI'
          ? 'Cliente não sabe informar.'
          : 'Nenhum requisito além da CNF.',
      req === 'SIM' ? 'ATENCAO' : req === 'NAO_SEI' ? 'PENDENTE' : 'OK',
      req === 'SIM'
        ? 'Levantar requisitos com Engenharia/Qualidade.'
        : req === 'NAO_SEI'
          ? 'Esclarecer com o cliente.'
          : 'Prosseguir.',
      req === 'SIM' ? 'Engenharia / Qualidade' : 'Comercial',
    ),
  )

  // ---------- 8. Volume e campanha mínima ----------
  const numPecas = Number(d.numPecas) || 0
  const demandaT = Number(d.demandaMensalT) || 0
  const campMin = param(app, 'CAMPANHAS_MINIMAS', produto)
  const minPecas = campMin ? Number(campMin.min_pecas || campMin.minPecas || 0) : 0
  const minT = campMin ? Number(campMin.min_t || campMin.minT || 0) : 0
  if (!numPecas && !demandaT) {
    quadro.push(
      linha(
        '8. Volume e campanha mínima',
        'Volume não informado.',
        'PENDENTE',
        'Informar nº de peças e/ou demanda mensal (t/mês).',
        'Comercial',
      ),
    )
  } else if ((minPecas && numPecas < minPecas) || (minT && demandaT < minT)) {
    quadro.push(
      linha(
        '8. Volume e campanha mínima',
        'Volume abaixo da campanha mínima (' +
          (minPecas ? minPecas + ' peças' : '') +
          (minPecas && minT ? ' / ' : '') +
          (minT ? minT + ' t/mês' : '') +
          ').',
        'VIABILIDADE_DE_PRODUCAO',
        'Viável como não consolidado — avaliar trial lote (fatia futura).',
        'PCP',
      ),
    )
  } else {
    quadro.push(
      linha(
        '8. Volume e campanha mínima',
        'Volume dentro da campanha mínima.',
        'OK',
        'Prosseguir.',
        'PCP',
      ),
    )
  }

  // ---------- 9. Coerência aço × aplicação ----------
  const coerencia = (() => {
    if (!acoInfo || !aplicInfo) return 'PENDENTE'
    const aplicacoesAco = acoInfo.dados.aplicacoes || acoInfo.dados.aplicacoes_compativeis
    if (!aplicacoesAco || !Array.isArray(aplicacoesAco)) return 'PENDENTE'
    return aplicacoesAco.indexOf(aplicacao) !== -1 ? 'OK' : 'ATENCAO'
  })()
  quadro.push(
    linha(
      '9. Coerência aço × aplicação',
      coerencia === 'PENDENTE'
        ? 'Sem dados de coerência nas premissas.'
        : coerencia === 'OK'
          ? 'Aço coerente com a aplicação.'
          : 'Aço incoerente com a aplicação.',
      coerencia,
      coerencia === 'PENDENTE'
        ? 'Importar composição/coerência de aços nas premissas.'
        : coerencia === 'OK'
          ? 'Prosseguir.'
          : 'Avaliar aço alternativo com Engenharia.',
      'Engenharia',
    ),
  )

  // Tratamentos especiais de barra chata em aços ligados (regra auxiliar da planilha)
  if (produto === 'BARRA_CHATA' && acoInfo && String(acoInfo.dados.ligado || '') === 'sim') {
    quadro.push(
      linha(
        'Regra auxiliar — barra chata em aço ligado',
        'Aço ligado com barra chata: tratamento especial aplicável.',
        'ATENCAO',
        'Validar tratamento especial com Engenharia/PCP.',
        'Engenharia / PCP',
      ),
    )
  }

  // --------- Resultado geral ---------
  const obrigatoriosPendentes = quadro.filter((l) => l.resultado === 'PENDENTE').length
  const temFora = quadro.some((l) => l.resultado === 'FORA')
  const temAtencao = quadro.some((l) => l.resultado === 'ATENCAO')
  const temViabilidade = quadro.some((l) => l.resultado === 'VIABILIDADE_DE_PRODUCAO')

  let resultadoTecnico
  if (obrigatoriosPendentes > 0) resultadoTecnico = 'INCOMPLETO'
  else if (temFora) resultadoTecnico = 'VERMELHO'
  else if (temAtencao) resultadoTecnico = 'AMARELO'
  else if (temViabilidade) resultadoTecnico = 'AMARELO'
  else resultadoTecnico = 'VERDE'

  const resumo =
    temAtencao && temViabilidade
      ? 'Amarelo condicionado + viabilidade de produção (trial lote).'
      : temAtencao
        ? 'Amarelo — condicionada (exige validação).'
        : temViabilidade
          ? 'Amarelo — viabilidade de produção (viável não consolidado → trial lote).'
          : resultadoTecnico === 'VERDE'
            ? 'Verde — condição normal / aceita.'
            : resultadoTecnico === 'VERMELHO'
              ? 'Vermelho — fora da condição normal.'
              : 'Incompleto — faltam critérios obrigatórios.'

  return { quadro, resultadoTecnico, resultadoResumo: resumo, cnf: CNF_PGQ }
}

// -------------------------------------------------------------------------
// Rotas
// -------------------------------------------------------------------------
routerAdd(
  'POST',
  '/backend/v1/consultas-mto',
  (e) => {
    const body = e.requestInfo().body || {}
    const col = $app.findCollectionByNameOrId('consultas_mto')

    const auth = e.auth
    const codigo = proximoCodigo($app)

    const rec = new Record(col)
    rec.set('codigo', codigo)
    rec.set('cliente_id', body.clienteId || '')
    rec.set('cliente_nome', body.clienteNome || '')
    rec.set('cliente_codigo_sap', body.clienteCodigoSap || '')
    rec.set('cliente_cnpj', body.clienteCnpj || '')
    rec.set('representante', body.representante || '')
    rec.set('responsavel_id', (auth && auth.id) || body.responsavelId || '')
    rec.set('responsavel_nome', body.responsavelNome || (auth && auth.name) || '')
    rec.set('oportunidade_id', body.oportunidadeId || '')
    rec.set('num_pecas', body.numPecas || 0)
    rec.set('demanda_mensal_t', body.demandaMensalT || 0)
    rec.set('anexos', body.anexos || '')
    rec.set('observacoes', body.observacoes || '')
    rec.set('produto', body.produto || '')
    rec.set('canto', body.canto || '')
    rec.set('conforme_cnf', body.conformeCnf === true)
    rec.set('dimensao1_mm', body.dimensao1Mm || 0)
    rec.set('dimensao2_mm', body.dimensao2Mm || 0)
    rec.set('comprimento_solicitado_mm', body.comprimentoSolicitadoMm || 0)
    rec.set('tolerancia_comprimento_pos', body.toleranciaComprimentoPos || 0)
    rec.set('tolerancia_comprimento_neg', body.toleranciaComprimentoNeg || 0)
    rec.set('aco', body.aco || '')
    rec.set('aplicacao', body.aplicacao || '')
    rec.set('requisitos_alem_cnf', body.requisitosAlemCnf || 'NAO')
    rec.set('ea_vigente', body.eaVigente === true)
    rec.set('ea_id', body.eaId || '')
    rec.set('peca_uso_final', body.pecaUsoFinal || '')
    rec.set('mp_disponivel', body.mpDisponivel || 'PENDENTE_PCP')
    rec.set('status', body.status || 'EM_ANALISE')

    $app.save(rec)

    // Motor de análise
    const entrada = {
      produto: body.produto,
      conformeCnf: body.conformeCnf,
      dimensao1Mm: body.dimensao1Mm,
      dimensao2Mm: body.dimensao2Mm,
      comprimentoSolicitadoMm: body.comprimentoSolicitadoMm,
      toleranciaComprimentoPos: body.toleranciaComprimentoPos,
      toleranciaComprimentoNeg: body.toleranciaComprimentoNeg,
      aco: body.aco,
      aplicacao: body.aplicacao,
      requisitosAlemCnf: body.requisitosAlemCnf,
      numPecas: body.numPecas,
      demandaMensalT: body.demandaMensalT,
    }
    const analise = analisar($app, entrada)
    rec.set('quadro', analise.quadro)
    rec.set('resultado_tecnico', analise.resultadoTecnico)
    rec.set('resultado_resumo', analise.resultadoResumo)
    $app.save(rec)

    // Trilha de eventos
    try {
      const evCol = $app.findCollectionByNameOrId('consultas_mto_eventos')
      const ev = new Record(evCol)
      ev.set('consulta_id', rec.id)
      ev.set('codigo', codigo)
      ev.set('evento', 'CRIACAO')
      ev.set('detalhes', 'Consulta criada. Resultado técnico: ' + analise.resultadoTecnico)
      ev.set('usuario_id', (auth && auth.id) || '')
      ev.set('usuario_nome', (auth && auth.name) || body.responsavelNome || '')
      $app.save(ev)
    } catch (_) {}

    return e.json(200, {
      success: true,
      id: rec.id,
      codigo,
      resultadoTecnico: analise.resultadoTecnico,
      resultadoResumo: analise.resultadoResumo,
      quadro: analise.quadro,
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'GET',
  '/backend/v1/consultas-mto/proximo-codigo',
  (e) => {
    const ano = String(new Date().getFullYear()).slice(-2)
    let seq = 0
    try {
      const rec = $app.findFirstRecordByFilter('consultas_mto_seq', "ano = '" + ano + "'")
      seq = rec.getInt('sequencial')
    } catch (_) {
      seq = 0
    }
    return e.json(200, {
      codigo: 'CONS-MTO-' + ano + '/' + String(seq + 1).padStart(4, '0'),
    })
  },
  $apis.requireAuth(),
)

routerAdd(
  'POST',
  '/backend/v1/consultas-mto/{id}/analise',
  (e) => {
    const rec = $app.findRecordById('consultas_mto', e.requestInfo().pathParams.id)
    const entrada = {
      produto: rec.getString('produto'),
      conformeCnf: rec.getBool('conforme_cnf'),
      dimensao1Mm: rec.getInt('dimensao1_mm'),
      dimensao2Mm: rec.getInt('dimensao2_mm'),
      comprimentoSolicitadoMm: rec.getInt('comprimento_solicitado_mm'),
      toleranciaComprimentoPos: rec.getInt('tolerancia_comprimento_pos'),
      toleranciaComprimentoNeg: rec.getInt('tolerancia_comprimento_neg'),
      aco: rec.getString('aco'),
      aplicacao: rec.getString('aplicacao'),
      requisitosAlemCnf: rec.getString('requisitos_alem_cnf'),
      numPecas: rec.getInt('num_pecas'),
      demandaMensalT: rec.getInt('demanda_mensal_t'),
    }
    const analise = analisar($app, entrada)
    rec.set('quadro', analise.quadro)
    rec.set('resultado_tecnico', analise.resultadoTecnico)
    rec.set('resultado_resumo', analise.resultadoResumo)
    $app.save(rec)
    try {
      const evCol = $app.findCollectionByNameOrId('consultas_mto_eventos')
      const ev = new Record(evCol)
      ev.set('consulta_id', rec.id)
      ev.set('codigo', rec.getString('codigo'))
      ev.set('evento', 'REANALISE')
      ev.set('detalhes', 'Motor de análise reexecutado. Resultado: ' + analise.resultadoTecnico)
      ev.set('usuario_id', (e.auth && e.auth.id) || '')
      ev.set('usuario_nome', (e.auth && e.auth.name) || '')
      $app.save(ev)
    } catch (_) {}
    return e.json(200, {
      success: true,
      resultadoTecnico: analise.resultadoTecnico,
      resultadoResumo: analise.resultadoResumo,
      quadro: analise.quadro,
    })
  },
  $apis.requireAuth(),
)
