// Badge de status da meta S&OP (compartilhado entre as visões mensal e anual).

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { METAS_SOP_STATUS_INFO, type MetasSopStatus } from '@/services/metas_sop_calc'

const STATUS_TONE_CLASS: Record<string, string> = {
  green: 'bg-green-100 text-green-800 border-green-200',
  emerald: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  blue: 'bg-blue-100 text-blue-800 border-blue-200',
  amber: 'bg-amber-100 text-amber-800 border-amber-200',
  orange: 'bg-orange-100 text-orange-800 border-orange-200',
  red: 'bg-red-100 text-red-800 border-red-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
}

export function MetasSopStatusBadge({ status }: { status: MetasSopStatus }) {
  const info = METAS_SOP_STATUS_INFO[status]
  return (
    <Badge
      variant="outline"
      className={cn(
        'text-[11px] whitespace-nowrap',
        STATUS_TONE_CLASS[info.tone] ?? STATUS_TONE_CLASS.slate,
      )}
    >
      {info.label}
    </Badge>
  )
}
