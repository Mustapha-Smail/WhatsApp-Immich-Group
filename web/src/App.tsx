import { useState } from 'react'
import { Link, Outlet, Route, Routes, useLocation } from 'react-router'
import { Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Separator } from '@/components/ui/separator'
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { AppSidebar } from '@/components/app-sidebar'
import { CommandMenu } from '@/components/command-menu'
import { useEditor } from '@/components/editor-context'
import { NAV } from '@/components/nav'
import { ThemeToggle } from '@/components/theme-toggle'
import { BirthdaysPage } from '@/pages/birthdays'
import { BridgePage } from '@/pages/bridge'
import { DashboardPage } from '@/pages/dashboard'
import { HistoryPage } from '@/pages/history'
import { MessagesPage } from '@/pages/messages'

function Layout() {
  const [searching, setSearching] = useState(false)
  const openEditor = useEditor()
  const { pathname } = useLocation()
  const page = NAV.find(item => (item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)))

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-14 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="mr-1 data-[orientation=vertical]:h-4" />
          <span className="truncate text-sm text-muted-foreground">{page?.label}</span>
          <span className="flex-1" />
          <Button variant="outline" size="sm" className="w-9 justify-start text-muted-foreground sm:w-56" onClick={() => setSearching(true)}>
            <Search />
            <span className="hidden flex-1 text-left sm:inline">Rechercher…</span>
            <Kbd className="hidden sm:inline-flex">⌘K</Kbd>
          </Button>
          <Button size="sm" onClick={() => openEditor()} className="hidden sm:inline-flex"><Plus /> Anniversaire</Button>
          <ThemeToggle />
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-8">
          <Outlet />
        </main>
      </SidebarInset>
      <CommandMenu open={searching} onOpenChange={setSearching} />
    </SidebarProvider>
  )
}

function NotFound() {
  return (
    <div className="py-24 text-center">
      <h1 className="text-3xl font-bold">Page introuvable</h1>
      <p className="mt-2 text-muted-foreground">Cette adresse ne correspond à aucune page.</p>
      <Button asChild className="mt-6"><Link to="/">Retour au tableau de bord</Link></Button>
    </div>
  )
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<DashboardPage />} />
        <Route path="anniversaires" element={<BirthdaysPage />} />
        <Route path="messages" element={<MessagesPage />} />
        <Route path="historique" element={<HistoryPage />} />
        <Route path="pont" element={<BridgePage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
