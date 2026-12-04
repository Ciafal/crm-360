// src/components/gestao-clientes/shared/exportarCsvExcel.ts
// Exportação de listas do drill-down para Excel (CSV com BOM UTF-8, abre direto no Excel).
// CSV nativo — sem instalar libs novas (Diretriz: não instalar dependências sem verificar).
import { toast } from 'sonner'

export function exportarCsvExcel(
  colunas: string[],
  linhas: (string | number)[][],
  nomeArquivo: string,
) {
  try {
    const esc = (v: string | number) => {
      const s = String(v ?? '')
      return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const csv = [colunas.map(esc).join(';'), ...linhas.map((l) => l.map(esc).join(';'))].join('\n')
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${nomeArquivo}_${new Date().toISOString().slice(0, 10)}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
    toast.success('Exportação concluída', {
      description: `${linhas.length} registros exportados para Excel (CSV).`,
    })
  } catch {
    toast.error('Falha ao exportar a lista')
  }
}
