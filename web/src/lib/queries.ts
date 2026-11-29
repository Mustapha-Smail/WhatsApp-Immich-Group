import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, type BirthdayInput, type Send, type Settings } from './api'

export const useOverview = () => useQuery({ queryKey: ['overview'], queryFn: api.overview, refetchInterval: 5000 })
export const useImports = (months: number) => useQuery({ queryKey: ['imports', months], queryFn: () => api.imports(months), refetchInterval: 60_000 })
export const useBirthdays = () => useQuery({ queryKey: ['birthdays'], queryFn: api.birthdays, refetchInterval: 60_000 })
export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: api.settings })
export const useSends = () => useQuery({ queryKey: ['sends'], queryFn: () => api.sends(), refetchInterval: 15_000 })

function useInvalidate() {
  const client = useQueryClient()
  return () => client.invalidateQueries()
}

const fail = (err: Error) => toast.error(err.message)

function sendToast(send: Send, success: string) {
  if (send.status === 'sent') toast.success(success)
  else if (send.status === 'simulated') toast.info('Simulation : rien n’a été envoyé')
  else if (send.status === 'uncertain') toast.warning('WhatsApp n’a pas confirmé l’envoi : vérifiez la discussion avant de renvoyer')
  else toast.error(`Échec de l’envoi : ${send.error ?? 'erreur inconnue'}`)
}

export function useSaveBirthday() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id, input }: { id?: number; input: BirthdayInput }) => (id ? api.updateBirthday(id, input) : api.createBirthday(input)),
    onSuccess: (b, { id }) => {
      toast.success(id ? `${b.name} mis à jour` : `${b.name} ajouté`)
      invalidate()
    },
    onError: fail,
  })
}

export function useToggleBirthday() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) => api.toggleBirthday(id, enabled),
    onSuccess: b => {
      toast.success(b.enabled ? `Message activé pour ${b.name}` : `Message désactivé pour ${b.name}`)
      invalidate()
    },
    onError: fail,
  })
}

export function useDeleteBirthday() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id }: { id: number; name: string }) => api.deleteBirthday(id),
    onSuccess: (_, { name }) => {
      toast.success(`${name} supprimé`)
      invalidate()
    },
    onError: fail,
  })
}

export function useImportBirthdays() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: api.importBirthdays,
    onSuccess: ({ created }) => {
      toast.success(`${created} anniversaire${created > 1 ? 's' : ''} importé${created > 1 ? 's' : ''}`)
      invalidate()
    },
    onError: fail,
  })
}

export function useTestBirthday() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id }: { id: number }) => api.testBirthday(id),
    onSuccess: send => { sendToast(send, 'Test envoyé dans votre discussion « Moi »'); invalidate() },
    onError: fail,
  })
}

export function useSendBirthday() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: ({ id }: { id: number; name: string }) => api.sendBirthday(id),
    onSuccess: (send, { name }) => { sendToast(send, `Message envoyé pour ${name}`); invalidate() },
    onError: fail,
  })
}

export function useSendPreview() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: api.sendPreview,
    onSuccess: send => { sendToast(send, 'Aperçu envoyé dans votre discussion « Moi »'); invalidate() },
    onError: fail,
  })
}

export function useRetrySend() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: api.retrySend,
    onSuccess: send => { sendToast(send, 'Message renvoyé'); invalidate() },
    onError: fail,
  })
}

export function useSaveSettings() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (settings: Partial<Settings>) => api.saveSettings(settings),
    onSuccess: saved => {
      client.setQueryData(['settings'], saved)
      client.invalidateQueries({ queryKey: ['overview'] })
      client.invalidateQueries({ queryKey: ['birthdays'] })
    },
    onError: fail,
  })
}

export function useBridgeAction() {
  const invalidate = useInvalidate()
  return useMutation({
    mutationFn: async (action: 'pause' | 'resume' | 'retryFailed' | 'rescan' | 'checkImmich') => {
      switch (action) {
        case 'pause': await api.pause(); return 'Imports en pause'
        case 'resume': await api.resume(); return 'Imports repris'
        case 'retryFailed': { const { requeued } = await api.retryFailed(); return `${requeued} élément${requeued > 1 ? 's' : ''} remis en file` }
        case 'rescan': { const { reset } = await api.rescan(); return reset ? 'L’historique sera relu au prochain démarrage' : 'Aucun parcours terminé à réinitialiser' }
        case 'checkImmich': { const r = await api.checkImmich(); return r.ok ? 'Immich répond' : `Immich ne répond pas : ${r.error}` }
      }
    },
    onSuccess: message => { toast.success(message); invalidate() },
    onError: fail,
  })
}
