import { ChevronDown, Clapperboard } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { CONSULTAS_MTO_MENU } from './ConsultasMtoMenu'

/** Dropdown "Consultas MTO" no header do CRM 360º — mesmo padrão do menu Reservas. */
export function ConsultasMtoDropdown({ compact = false }: { compact?: boolean }) {
  const location = useLocation()
  const ativo = location.pathname.startsWith('/crm360/consultas-mto')

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
            compact ? 'px-2 py-1 text-xs' : 'px-3 py-1.5 text-sm',
            ativo
              ? 'bg-primary/10 text-primary'
              : 'text-foreground/80 hover:bg-muted hover:text-foreground',
          )}
          aria-haspopup="menu"
        >
          <Clapperboard className="h-4 w-4" />
          Consultas MTO
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel className="text-xs uppercase tracking-wide text-muted-foreground">
          Consultas MTO — Make to Order
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {CONSULTAS_MTO_MENU.map((item) => {
          const Icon = item.icon
          return (
            <DropdownMenuItem key={item.id} asChild>
              <Link
                to={item.href}
                className="flex w-full cursor-pointer flex-col gap-0.5"
                aria-current={location.pathname === item.href ? 'page' : undefined}
              >
                <span className="flex items-center gap-2 text-sm font-medium">
                  <Icon className="h-4 w-4 text-muted-foreground" />
                  {item.label}
                </span>
                {!compact && (
                  <span className="pl-6 text-xs text-muted-foreground">{item.descricao}</span>
                )}
              </Link>
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
