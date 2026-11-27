/// <reference path="../pb_data/types.d.ts" />
// migrate:up — S&OP 2027 (Planejamento Comercial 2027): metas por cliente, classificação, potencial, auditoria, parâmetros
// Idempotente: só cria coleções/tabelas se ainda não existirem.
migrate(
  (app) => {
    // ------------------------------------------------------------------
    // 1. sop_meta — uma linha por cliente × ano de planejamento
    // ------------------------------------------------------------------
    if (!app.hasTable('sop_meta')) {
      app.save(
        new Collection({
          name: 'sop_meta',
          type: 'base',
          listRule: null,
          viewRule: null,
          createRule: null,
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: 'cliente_id', type: 'text', required: true },
            { name: 'cliente_codigo', type: 'text' },
            { name: 'cliente_nome', type: 'text' },
            { name: 'vendedor_id', type: 'text' },
            { name: 'vendedor_nome', type: 'text' },
            { name: 'ano', type: 'number', required: true },
            // Metas por cenário (t/ano)
            { name: 'meta_conservadora', type: 'number' },
            { name: 'meta_realista', type: 'number' },
            { name: 'meta_otimista', type: 'number' },
            // Meta sugerida pelo SISTEMA — preservada, nunca sobrescrita
            { name: 'meta_sistema', type: 'number' },
            { name: 'metodo_base', type: 'text' }, // 'ponderado' | 'tendencia'
            { name: 'nivel_confianca', type: 'text' }, // 'alta' | 'media' | 'baixa'
            // Proposta humana
            { name: 'meta_proposta_vendedor', type: 'number' },
            { name: 'justificativa_vendedor', type: 'text' },
            { name: 'meta_aprovada', type: 'number' },
            { name: 'justificativa_gestor', type: 'text' },
            { name: 'status_aprovacao', type: 'text' }, // PENDENTE | PROPOSTA_VENDEDOR | APROVADA | REJEITADA
            { name: 'crescimento_2027x2026_percent', type: 'number' },
            { name: 'incremento_tons', type: 'number' },
            { name: 'faturamento_previsto_brl', type: 'number' },
            { name: 'margem_prevista_brl', type: 'number' },
            // Memória de cálculo completa (JSON serializado)
            { name: 'memoria_calculo', type: 'text' },
            // Campos editáveis de potencial
            { name: 'potencial_total_tons', type: 'number' },
            { name: 'participacao_atual_percent', type: 'number' },
            { name: 'participacao_pretendida_percent', type: 'number' },
            { name: 'potencial_disponivel_tons', type: 'number' },
            { name: 'potencial_capturavel_tons', type: 'number' },
            { name: 'potencial_fonte', type: 'text' }, // comprovado | estimativa_comercial | inferencia_sistema
            { name: 'potencial_confianca', type: 'text' }, // alta | media | baixa
            { name: 'potencial_atualizado_em', type: 'text' }, // ISO
            // Classificação estratégica editável com justificativa
            { name: 'classificacao', type: 'text' }, // EXPANSAO | CRESCIMENTO_ORGANICO | MANUTENCAO | RECUPERACAO | REATIVACAO | NOVOS_CLIENTES | RISCO
            { name: 'classificacao_sugerida', type: 'text' },
            { name: 'classificacao_justificativa', type: 'text' },
            { name: 'classificacao_editada_por', type: 'text' },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onUpdate: true },
          ],
          indexes: ['CREATE UNIQUE INDEX idx_sop_meta_cliente_ano ON sop_meta (cliente_id, ano)'],
        }),
      )
    }

    // ------------------------------------------------------------------
    // 2. sop_analise_cliente — análise estatística determinística cacheada
    // ------------------------------------------------------------------
    if (!app.hasTable('sop_analise_cliente')) {
      app.save(
        new Collection({
          name: 'sop_analise_cliente',
          type: 'base',
          listRule: null,
          viewRule: null,
          createRule: null,
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: 'cliente_id', type: 'text', required: true },
            { name: 'ano', type: 'number' },
            { name: 'tendencia', type: 'text' }, // crescimento | estavel | reducao | sem-dados
            { name: 'regularidade', type: 'text' }, // alta | media | baixa | sem-dados
            { name: 'sazonalidade', type: 'text' }, // JSON: perfil mensal
            { name: 'eventos_atipicos', type: 'text' }, // JSON: lista de eventos
            { name: 'produtos_abandonados', type: 'text' }, // JSON
            { name: 'dependencia_familias', type: 'text' }, // JSON
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onUpdate: true },
          ],
          indexes: [
            'CREATE UNIQUE INDEX idx_sop_analise_cliente_ano ON sop_analise_cliente (cliente_id, ano)',
          ],
        }),
      )
    }

    // ------------------------------------------------------------------
    // 3. sop_potencial — edições de potencial com trilha
    // ------------------------------------------------------------------
    if (!app.hasTable('sop_potencial')) {
      app.save(
        new Collection({
          name: 'sop_potencial',
          type: 'base',
          listRule: null,
          viewRule: null,
          createRule: null,
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: 'cliente_id', type: 'text', required: true },
            { name: 'ano', type: 'number' },
            { name: 'potencial_total_tons', type: 'number' },
            { name: 'participacao_atual_percent', type: 'number' },
            { name: 'participacao_pretendida_percent', type: 'number' },
            { name: 'potencial_disponivel_tons', type: 'number' },
            { name: 'potencial_capturavel_tons', number: 'x' },
            { name: 'potencial_fonte', type: 'text' },
            { name: 'potencial_confianca', type: 'text' },
            { name: 'editado_por', type: 'text' },
            { name: 'editado_por_nome', type: 'text' },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onUpdate: true },
          ],
          indexes: [
            'CREATE UNIQUE INDEX idx_sop_potencial_cliente_ano ON sop_potencial (cliente_id, ano)',
          ],
        }),
      )
    }

    // ------------------------------------------------------------------
    // 4. sop_audit — trilha de auditoria completa
    // ------------------------------------------------------------------
    if (!app.hasTable('sop_audit')) {
      app.save(
        new Collection({
          name: 'sop_audit',
          type: 'base',
          listRule: null,
          viewRule: null,
          createRule: null,
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: 'entidade', type: 'text', required: true }, // sop_meta | sop_potencial | sop_config
            { name: 'entidade_id', type: 'text', required: true },
            { name: 'cliente_id', type: 'text' },
            { name: 'acao', type: 'text', required: true }, // EDITAR_PROPOSTA | APROVAR | REJEITAR | EDITAR_POTENCIAL | EDITAR_CLASSIFICACAO | PARAMETRIZAR_PESOS | RECALCULAR
            { name: 'campo', type: 'text' },
            { name: 'valor_anterior', type: 'text' },
            { name: 'valor_novo', type: 'text' },
            { name: 'justificativa', type: 'text' },
            { name: 'usuario_id', type: 'text' },
            { name: 'usuario_nome', type: 'text' },
            { name: 'usuario_role', type: 'text' },
            { name: 'created', type: 'autodate', onCreate: true },
          ],
          indexes: ['CREATE INDEX idx_sop_audit_entidade_id ON sop_audit (entidade, entidade_id)'],
        }),
      )
    }

    // ------------------------------------------------------------------
    // 5. sop_config — parâmetros (pesos da média ponderada)
    // ------------------------------------------------------------------
    if (!app.hasTable('sop_config')) {
      app.save(
        new Collection({
          name: 'sop_config',
          type: 'base',
          listRule: null,
          viewRule: null,
          createRule: null,
          updateRule: null,
          deleteRule: null,
          fields: [
            { name: 'chave', type: 'text', required: true },
            { name: 'valor', type: 'text' },
            { name: 'atualizado_por', type: 'text' },
            { name: 'created', type: 'autodate', onCreate: true },
            { name: 'updated', type: 'autodate', onUpdate: true },
          ],
          indexes: ['CREATE UNIQUE INDEX idx_sop_config_chave ON sop_config (chave)'],
        }),
      )
    }
  },
  (app) => {
    // migrate:down — remove as coleções S&OP 2027
    for (const name of [
      'sop_config',
      'sop_audit',
      'sop_potencial',
      'sop_analise_cliente',
      'sop_meta',
    ]) {
      if (app.hasTable(name)) {
        const c = app.findCollectionByNameOrId(name)
        app.delete(c)
      }
    }
  },
)
