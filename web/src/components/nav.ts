import { Cake, History, LayoutDashboard, MessageSquareHeart, Workflow } from 'lucide-react'

export const NAV = [
  { to: '/', label: 'Tableau de bord', icon: LayoutDashboard },
  { to: '/anniversaires', label: 'Anniversaires', icon: Cake },
  { to: '/messages', label: 'Messages', icon: MessageSquareHeart },
  { to: '/historique', label: 'Historique', icon: History },
  { to: '/pont', label: 'Pont WhatsApp → Immich', icon: Workflow },
] as const
