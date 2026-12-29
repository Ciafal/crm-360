import { useEffect, useMemo, useRef, useState } from 'react'
import { Loader2, Save, Upload } from 'lucide-react'
import pb from '@/lib/pocketbase/client'
import { consultasMtoService } from '@/services/consultas_mto_service'
import { useAuth } from '@/hooks/use-auth'
import { useToast } from '@/hooks/use-toast'
import type { ParametroMto } from '@/types/consultas_mto'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'

const TABELAS = [
  { value: 'PRODUTOS', label: 'Produtos (faixas L1 e seção)' },
  { value: 'COMPRIMENTOS_L2', label: 'Comprimentos L2' },
  { value: 'ACOS', label: 'Aços' },
  { value: 'APLICACOES', label: 'Aplicações' },
  { value: 'PRAZOS', label: 'Prazos' },
  { value: 'CNF', label: 'CNF (Condição Normal de Fornecimento)' },
  { value: 'CAMPANHAS_MINIMAS', label: 'Campanhas mínimas' },
]

const ORIGENS = ['IMPORTACAO', 'PLANILHA_COMERCIAL', 'MANUAL_PDF', 'AJUSTE_MANUAL']

/** Valor do filtro "todas as tabelas" no Select (o valor "" não é aceito pelo radix). */
const TODAS = 'all'

/** Tela "Parâmetros e Premissas Técnicas" — Consultas MTO.
 *  Listagem por tabela + importação CSV/TSV (auditoria no backend).
 *  Manutenção (importar/ativar/desativar) restrita a ADMIN; demais perfis só leitura. */
export default function ConsultasMtoParametros() {
  const { user } = useAuth()
  const { toast } = useToast()
  const fileRef = useRef<HTMLInputElement>(null)

  const isAdmin = useMemo(
    () =>
      ['ADMIN', 'ADMINISTRADOR', 'DEV', 'TI', 'TECNICO', 'QUALIDADE'].includes(
        (user?.role || '').toString().toUpperCase(),
      ),
    [user?.role],
  )

  const [params, setParams] = useState<ParametroMto[]>([])
  const [carregando, setCarregando] = useState(true)
  const [tabelaFiltro, setTabelaFiltro] = useState(TODAS)
  const [tabelaImport, setTabelaImport] = useState('PRODUTOS')
  const [origem, setOrigem] = useState('IMPORTACAO')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [importando, setImportando] = useState(false)
  const [editando, setEditando] = useState<ParametroMto | null>(null)
  const [dadosTexto, setDadosTexto] = useState('')
  const [salvando, setSalvando] = useState(false)

  function carregar() {
    setCarregando(true)
    consultasMtoService
      .listarParametros(tabelaFiltro === TODAS ? undefined : tabelaFiltro)
      .then(setParams)
      .finally(() => setCarregando(false))
  }

  useEffect(carregar, [tabelaFiltro])

  async function importar() {
    if (!arquivo) {
      toast({
        title: 'Selecione um arquivo CSV/TSV',
        description: 'Exporte a planilha como CSV ou TSV — XLSX binário não é suportado.',
        variant: 'destructive',
      })
      return
    }
    setImportando(true)
    const res = await consultasMtoService.importarPremissas(arquivo, tabelaImport, origem)
    setImportando(false)
    if (res.ok) {
      toast({
        title: 'Premissas importadas',
        description: `${res.importados} registro(s) processado(s) na tabela ${tabelaImport}, com trilha de auditoria.`,
      })
      setArquivo(null)
      if (fileRef.current) fileRef.current.value = ''
      carregar()
    } else {
      toast({
        title: 'Erro na importação',
        description: (res.erros || []).join(' '),
        variant: 'destructive',
      })
    }
  }

  function abrirEdicao(p: ParametroMto) {
    setEditando(p)
    setDadosTexto(JSON.stringify(p.dados, null, 2))
  }

  async function salvarEdicao() {
    if (!editando) return
    let dados: Record<string, unknown>
    try {
      dados = JSON.parse(dadosTexto)
    } catch {
      toast({
        title: 'JSON inválido',
        description: 'Corrija o conteúdo do campo dados antes de salvar.',
        variant: 'destructive',
      })
      return
    }
    setSalvando(true)
    try {
      const anterior = JSON.stringify(editando.dados)
      await pb.collection('consultas_mto_params').update(editando.id, {
        dados,
        alterado_por: user?.name || user?.id || '',
      })
      try {
        const evCol = pb.collection('consultas_mto_eventos')
        await evCol.create({
          consulta_id: 'PARAMS_' + editando.tabela,
          codigo: editando.tabela + '/' + editando.chave,
          evento: 'PREMISSA_EDITADA',
          detalhes: 'Antes: ' + anterior + ' | Depois: ' + JSON.stringify(dados),
          usuario_id: user?.id || '',
          usuario_nome: user?.name || '',
        })
      } catch {
        /* trilha best-effort */
      }
      toast({ title: 'Parâmetro atualizado', description: `${editando.tabela}/${editando.chave}` })
      setEditando(null)
      carregar()
    } catch (e: unknown) {
      toast({
        title: 'Erro ao salvar',
        description: e instanceof Error ? e.message : 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSalvando(false)
    }
  }

  async function alternarAtivo(p: ParametroMto, novoAtivo: boolean) {
    const ok = await consultasMtoService.ativarParametro(p.id, novoAtivo)
    if (ok) {
      try {
        await pb.collection('consultas_mto_eventos').create({
          consulta_id: 'PARAMS_' + p.tabela,
          codigo: p.tabela + '/' + p.chave,
          evento: novoAtivo ? 'PREMISSA_ATIVADA' : 'PREMISSA_INATIVADA',
          detalhes: 'Ativo: ' + novoAtivo,
          usuario_id: user?.id || '',
          usuario_nome: user?.name || '',
        })
      } catch {
        /* trilha best-effort */
      }
      carregar()
    } else {
      toast({ title: 'Não foi possível alterar o parâmetro.', variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Parâmetros e Premissas Técnicas</h1>
        <p className="text-sm text-muted-foreground">
          Consultas MTO — base de premissas do motor de análise. O motor lê estes valores do banco:
          nada de valores fixos no código-fonte.
        </p>
      </div>

      {/* Importação CSV/TSV */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Importar premissas (CSV/TSV)</CardTitle>
          <CardDescription>
            O motor JSVM do PocketBase não lê XLSX binário: exporte a planilha como CSV ou TSV
            (delimitador “;”, “,” ou tabulação). Cabeçalho obrigatório: <code>chave</code>; colunas
            opcionais: <code>descricao</code>, <code>grupo</code> e demais colunas viram campos de{' '}
            <code>dados</code>. Cada linha importada registra auditoria (valor anterior → novo).
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <Label>Tabela de destino</Label>
            <Select value={tabelaImport} onValueChange={setTabelaImport}>
              <SelectTrigger aria-label="Tabela de destino">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TABELAS.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Origem</Label>
            <Select value={origem} onValueChange={setOrigem}>
              <SelectTrigger aria-label="Origem">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ORIGENS.map((o) => (
                  <SelectItem key={o} value={o}>
                    {o}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="premissas-arquivo">Arquivo (CSV/TSV)</Label>
            <Input
              id="premissas-arquivo"
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
              disabled={!isAdmin || importando}
              onChange={(ev) => setArquivo(ev.target.files?.[0] || null)}
            />
          </div>
          <div className="flex items-end">
            <Button onClick={importar} disabled={!isAdmin || importando || !arquivo}>
              {importando ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Upload className="mr-2 h-4 w-4" />
              )}
              Importar
            </Button>
          </div>
          {!isAdmin && (
            <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">
              Importação e edição restritas a administradores — seu perfil tem acesso somente
              leitura.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Listagem por tabela */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <div>
            <CardTitle className="text-base">Parâmetros cadastrados</CardTitle>
            <CardDescription>
              Fonte dos 9 critérios do motor — versão vigente usada na análise de cada consulta.
            </CardDescription>
          </div>
          <div className="w-64">
            <Select value={tabelaFiltro} onValueChange={setTabelaFiltro}>
              <SelectTrigger aria-label="Filtrar por tabela">
                <SelectValue placeholder="Todas as tabelas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as tabelas</SelectItem>
                {TABELAS.map((t) => (
                  <SelectItem key={t.value} value={t.value}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {carregando ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          ) : params.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nenhum parâmetro cadastrado nesta tabela.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tabela</TableHead>
                    <TableHead>Chave</TableHead>
                    <TableHead>Descrição</TableHead>
                    <TableHead>Dados</TableHead>
                    <TableHead>Origem</TableHead>
                    <TableHead>Ativo</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {params.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs">{p.tabela}</TableCell>
                      <TableCell className="font-mono text-xs font-semibold">{p.chave}</TableCell>
                      <TableCell className="text-xs">{p.descricao || '—'}</TableCell>
                      <TableCell className="max-w-[320px] truncate font-mono text-xs text-muted-foreground">
                        {JSON.stringify(p.dados)}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[10px]">
                          {p.origem || '—'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Switch
                          checked={p.ativo}
                          disabled={!isAdmin}
                          onCheckedChange={(v) => alternarAtivo(p, v)}
                          aria-label={`Ativar ${p.chave}`}
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!isAdmin}
                          onClick={() => abrirEdicao(p)}
                        >
                          <Save className="mr-1 h-3.5 w-3.5" /> Editar dados
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edição inline do JSON de dados */}
      {editando && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Editar dados — {editando.tabela}/{editando.chave}
            </CardTitle>
            <CardDescription>
              JSON de premissas. A alteração registra trilha de auditoria.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              value={dadosTexto}
              onChange={(ev) => setDadosTexto(ev.target.value)}
              rows={8}
              className="font-mono text-xs"
              aria-label="Dados do parâmetro em JSON"
            />
            <div className="flex gap-2">
              <Button onClick={salvarEdicao} disabled={salvando}>
                {salvando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Salvar
              </Button>
              <Button variant="outline" onClick={() => setEditando(null)}>
                Cancelar
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
