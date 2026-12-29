/// <reference path="../pb_data/types.d.ts" />
//
// Consultas MTO — seeds OFICIAIS do Manual do Filtro de Consultas (CNF PGQ 8.2.001).
// NENHUMA linha da planilha comercial vai em código: premissas comerciais entram
// pelo app (Parâmetros e Premissas Técnicas → importação CSV/TSV).
// Idempotente: aplica defaults apenas se a chave não existir ainda.

migrate(
  (db) => {
    const seeds = [
      // tabela PRODUTOS — faixas L1 do manual
      {
        tabela: 'PRODUTOS',
        chave: 'REDONDO',
        descricao: 'Redondo (L1 do manual)',
        dados: { l1_min: 9.53, l1_max: 76.2 },
      },
      {
        tabela: 'PRODUTOS',
        chave: 'QUADRADO',
        descricao: 'Quadrado (L1 do manual)',
        dados: { l1_min: 12.7, l1_max: 50.8 },
      },
      {
        tabela: 'PRODUTOS',
        chave: 'BARRA_CHATA',
        descricao: 'Barra Chata (L1 do manual)',
        dados: {
          l1_min: 18.0,
          l1_max: 101.6,
          area_min: 84.375,
          area_max: 1935.48,
          espessura_especial: 7.94,
          largura_min_espessura_especial: 25.4,
        },
      },
      {
        tabela: 'PRODUTOS',
        chave: 'CANTONEIRA',
        descricao: 'Cantoneira (L1 do manual)',
        dados: {
          l1_min: 19.05,
          l1_max: 50.8,
          area_min: 84.375,
          area_max: 1935.48,
          espessura_especial: 7.94,
          largura_min_espessura_especial: 25.4,
        },
      },
      // tabela CAMPANHAS_MINIMAS — pendência comercial (sem valor do manual)
      {
        tabela: 'CAMPANHAS_MINIMAS',
        chave: 'REDONDO',
        descricao: 'Redondo (a definir)',
        dados: { pendente: 'sem valor homologado' },
      },
      {
        tabela: 'CAMPANHAS_MINIMAS',
        chave: 'QUADRADO',
        descricao: 'Quadrado (a definir)',
        dados: { pendente: 'sem valor homologado' },
      },
      {
        tabela: 'CAMPANHAS_MINIMAS',
        chave: 'BARRA_CHATA',
        descricao: 'Barra Chata (a definir)',
        dados: { pendente: 'sem valor homologado' },
      },
      {
        tabela: 'CAMPANHAS_MINIMAS',
        chave: 'CANTONEIRA',
        descricao: 'Cantoneira (a definir)',
        dados: { pendente: 'sem valor homologado' },
      },
      // tabela CNF
      {
        tabela: 'CNF',
        chave: 'PGQ_8_2_001',
        descricao: 'Condição Normal de Fornecimento vigente',
        dados: { codigo: 'PGQ 8.2.001', nome: 'CNF PGQ 8.2.001' },
      },
      // tabela PRAZOS — prazo oficial do manual
      {
        tabela: 'PRAZOS',
        chave: 'RESPUESTA_CONSULTA',
        descricao: 'Prazo de resposta da consulta',
        dados: { dias_uteis: 3 },
      },
      {
        tabela: 'PRAZOS',
        chave: 'TRIAL_LOTE',
        descricao: 'Prazo de trial lote',
        dados: { pendente: 'sem valor homologado' },
      },
    ]

    for (const s of seeds) {
      let existe = null
      try {
        existe = db.findFirstRecordByFilter(
          'consultas_mto_params',
          "tabela = '" + s.tabela + "' && chave = '" + s.chave + "'",
        )
      } catch (_) {
        existe = null
      }
      if (existe) continue
      const col = db.findCollectionByNameOrId('consultas_mto_params')
      const rec = new Record(col)
      rec.set('tabela', s.tabela)
      rec.set('chave', s.chave)
      rec.set('descricao', s.descricao)
      rec.set('dados', s.dados)
      rec.set('ativo', true)
      rec.set('origem', 'MANUAL_PDF')
      rec.set('alterado_por', 'seed')
      db.save(rec)
    }
  },
  (db) => {
    // rollback: remove apenas os seeds desta migration (por origem)
    try {
      const recs = db.findRecordsByFilter(
        'consultas_mto_params',
        "origem = 'MANUAL_PDF' && alterado_por = 'seed'",
        '',
        500,
        0,
      )
      for (const r of recs) db.delete(r)
    } catch (_) {}
  },
)
