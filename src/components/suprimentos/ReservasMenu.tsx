// Menu "Suprimentos ▾" do HUB — entrada Gestão de Reservas com os 10 subitens do escopo.
// Subitens sem implementação na fatia atual navegam para a rota do subitem,
// que renderiza o placeholder "Fatia futura" (ReservasFatiaFutura).

import { useLocation } from 'react-router-dom'
import { ChevronDown, PackageSearch } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

export const RESERVAS_MENU_ITEMS = [
  { name: 'Dashboard', path: '/crm360/suprimentos/reservas', fatiaAtual: true },
  { name: 'Nova reserva', path: '/crm360/suprimentos/reservas/nova', fatiaAtual: true },
  { name: 'Minhas reservas', path: '/crm360/suprimentos/reservas/minhas', fatiaAtual: true },
  { name: 'Consulta geral', path: '/crm360/suprimentos/reservas/consulta', fatiaAtual: true },
  {
    name: 'Separação de materiais',
    path: '/crm360/suprimentos/reservas/separacao',
    fatiaAtual: false,
  },
  { name: 'Atendimento', path: '/crm360/suprimentos/reservas/atendimento', fatiaAtual: false },
  { name: 'Administração', path: '/crm360/suprimentos/reservas/administracao', fatiaAtual: false },
  { name: 'Histórico', path: '/crm360/suprimentos/reservas/historico', fatiaAtual: false },
  { name: 'Indicadores', path: '/crm360/suprimentos/reservas/indicadores', fatiaAtual: false },
  {
    name: 'Parametrizações',
    path: '/crm360/suprimentos/reservas/parametrizacoes',
    fatiaAtual: false,
  },
]

const BASE = '/crm360/suprimentos/reservas'

export function ReservasMenuDropdown({ compact = false }: { compact?: boolean }) {
  const location = useLocation()
  const ativo = location.pathname.startsWith(BASE)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn(
            'h-8 px-2 text-xs font-semibold rounded-lg gap-1 shrink-0',
            ativo
              ? 'bg-[#003A70] text-white font-semibold shadow-2xs hover:text-white'
              : 'text-slate-600 hover:text-[#003A70] hover:bg-slate-100/70',
          )}
          aria-label="Menu Suprimentos — Gestão de Reservas"
        >
          <span className="whitespace-nowrap">{compact ? 'Suprimentos ▾' : 'Suprimentos'}</span>
          <ChevronDown className="w-3.5 h-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-64 p-2.5 rounded-2xl shadow-lg border border-slate-200 bg-white"
      >
        <DropdownMenuLabel className="font-serif text-xs font-bold text-[#003A70] uppercase tracking-wider flex items-center gap-1.5">
          <PackageSearch className="w-3.5 h-3.5" /> Suprimentos — Gestão de Reservas
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {RESERVAS_MENU_ITEMS.map((item) => (
          <DropdownMenuItem key={item.path} asChild className="cursor-pointer rounded-lg py-1.5">
            <a
              href={item.path}
              className="flex items-center justify-between w-full text-xs"
              data-testid={`menu-reservas-${item.path.replace(BASE + '/', '').replace(BASE, 'dashboard')}`}
            >
              <span className="text-slate-700 font-medium">{item.name}</span>
              {!item.fatiaAtual && (
                <span className="text-[9px] font-bold uppercase rounded-full bg-slate-100 text-slate-500 border border-slate-200 px-1.5 py-0.5">
                  Fatia futura
                </span>
              )}
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default ReservasMenuDropdown
