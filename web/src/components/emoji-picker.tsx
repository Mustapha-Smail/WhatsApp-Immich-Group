import { Smile } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

const EMOJIS = ['🎂', '🎉', '🥳', '🎈', '🎁', '🍰', '🧁', '🕯️', '✨', '🌟', '💐', '🌸', '❤️', '🧡', '💛', '💚', '💙', '💜', '🤗', '😘', '😍', '🙌', '👏', '🥂', '🍾', '🎊', '🌞', '🫶', '😄', '🙏']

export function EmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="Insérer un emoji">
          <Smile />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-2" align="end">
        <div className="grid grid-cols-6 gap-1">
          {EMOJIS.map(e => (
            <button key={e} type="button" onClick={() => onPick(e)} className="rounded-md p-1 text-xl hover:bg-accent focus-visible:outline-2" aria-label={e}>
              {e}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
