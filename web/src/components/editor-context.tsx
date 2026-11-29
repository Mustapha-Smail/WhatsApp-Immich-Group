import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import { BirthdaySheet } from '@/components/birthday-sheet'
import type { Birthday } from '@/lib/api'

const EditorContext = createContext<(birthday?: Birthday | null) => void>(() => {})

/** One birthday editor for the whole app, so any page or the command menu can open it. */
export function EditorProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; birthday: Birthday | null }>({ open: false, birthday: null })
  const open = useCallback((birthday?: Birthday | null) => setState({ open: true, birthday: birthday ?? null }), [])
  return (
    <EditorContext.Provider value={open}>
      {children}
      <BirthdaySheet open={state.open} birthday={state.birthday} onOpenChange={o => setState(s => ({ ...s, open: o }))} />
    </EditorContext.Provider>
  )
}

export const useEditor = () => useContext(EditorContext)
