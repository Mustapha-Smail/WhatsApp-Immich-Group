import { NavLink, useLocation } from 'react-router'
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarRail } from '@/components/ui/sidebar'
import { NAV } from '@/components/nav'
import { Dot, WHATSAPP_LABELS, whatsappTone } from '@/components/status'
import { useOverview } from '@/lib/queries'

export function AppSidebar() {
  const { pathname } = useLocation()
  const { data } = useOverview()
  const today = data?.birthdays.upcoming.filter(b => b.next.daysUntil === 0).length ?? 0
  const failed = data?.uploads.stats.failed ?? 0

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <NavLink to="/">
                <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-marigold text-lg" aria-hidden>🎂</span>
                <span className="grid leading-tight">
                  <span className="font-heading text-base font-semibold">Famille</span>
                  <span className="text-xs text-muted-foreground">Journal de la famille</span>
                </span>
              </NavLink>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV.map(item => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton asChild isActive={item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)} tooltip={item.label}>
                    <NavLink to={item.to}>
                      <item.icon />
                      <span>{item.label}</span>
                    </NavLink>
                  </SidebarMenuButton>
                  {item.to === '/anniversaires' && today > 0 && <SidebarMenuBadge className="bg-rose text-white">{today}</SidebarMenuBadge>}
                  {item.to === '/pont' && failed > 0 && <SidebarMenuBadge className="text-destructive">{failed}</SidebarMenuBadge>}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        {data && (
          <div className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
            <Dot tone={whatsappTone(data.whatsapp.state)} pulse={data.whatsapp.state !== 'ready'} />
            <span className="truncate group-data-[collapsible=icon]:hidden">
              WhatsApp : {WHATSAPP_LABELS[data.whatsapp.state].toLowerCase()}
            </span>
          </div>
        )}
        {data && <p className="truncate px-2 text-xs text-muted-foreground group-data-[collapsible=icon]:hidden">v{data.version}{data.user && `, connecté : ${data.user}`}</p>}
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
