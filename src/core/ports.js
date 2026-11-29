/**
 * Ports: the contracts the core depends on. Adapters in src/adapters implement them,
 * and src/app.js picks which implementation to plug in (real, dry-run or fixtures).
 *
 * @typedef {object} IncomingMessage
 * @property {string} id          Stable message id, used as the dedupe key
 * @property {string} chatId
 * @property {string} kind        'image', 'video', ... (see SUPPORTED_KINDS)
 * @property {number} timestamp   Unix seconds
 * @property {() => Promise<{mimetype: string, data: Buffer} | null>} download
 *
 * @typedef {object} MessageSource
 * @property {(handler: (msg: IncomingMessage) => void) => void} onMessage
 * @property {(handler: (reason: string) => void) => void} onDisconnect
 * @property {() => Promise<void>} connect
 * @property {() => Promise<Array<{id: string, name: string}>>} listGroups
 * @property {(groupId: string, limit: number) => Promise<IncomingMessage[]>} fetchHistory  limit 0 = all available
 * @property {(groupId: string) => Promise<number>} [historySize]  Optional; media available so far, used to follow history sync
 * @property {(groupId: string) => Promise<{endOfHistory: boolean, requested?: boolean, state?: string, detail?: string}>} [requestOlderHistory]  Optional; asks for older history
 * @property {() => Promise<void>} disconnect
 *
 * @typedef {object} UploadRequest
 * @property {string} filePath
 * @property {string} filename
 * @property {string} mimetype
 * @property {number} takenAt        Unix seconds
 * @property {string} deviceAssetId  The message id
 *
 * @typedef {object} MediaLibrary
 * @property {(options?: {quiet?: boolean}) => Promise<{album: {id: string, assetCount: number|null}|null}|void>} verifyAccess  Read-only check; throws when misconfigured
 * @property {(req: UploadRequest) => Promise<{assetId: string, duplicate: boolean}>} upload
 * @property {(assetId: string) => Promise<void>} addToAlbum
 * @property {(items: Array<{id: string, checksum: string}>) => Promise<Map<string, string>>} [findExisting]  id -> existing asset id
 *
 * @typedef {object} Job
 * @property {string} id
 * @property {string} filename
 * @property {string} mimetype
 * @property {number} takenAt
 * @property {'pending'|'uploaded'|'done'|'failed'} status
 * @property {string|null} assetId
 * @property {number} attempts
 * @property {string|null} lastError
 *
 * @typedef {object} JobRepository
 * @property {(id: string) => boolean} has
 * @property {(job: {id: string, filename: string, mimetype: string, takenAt: number}) => boolean} enqueue
 * @property {(now: number, limit: number) => Job[]} nextBatch
 * @property {(id: string, assetId: string) => void} markUploaded
 * @property {(id: string) => void} markDone
 * @property {(id: string, error: string, retryAt: number|null) => void} recordFailure  null = permanent
 * @property {() => number} retryFailed
 * @property {() => Record<string, number>} stats
 * @property {() => boolean} isPaused
 * @property {(paused: boolean) => void} setPaused
 * @property {(key: string) => string|undefined} getSetting
 * @property {(key: string, value: string) => void} setSetting
 *
 * @typedef {object} MediaStore
 * @property {(name: string) => string} pathOf
 * @property {(name: string) => boolean} exists
 * @property {(name: string, data: Buffer) => Promise<void>} save
 * @property {(name: string) => Promise<void>} remove
 *
 * @typedef {object} MessageSender
 * @property {(chatId: string, text: string) => Promise<{id: string|null}>} sendText  Throws when not sent; errors with `uncertain: true` may have been sent
 * @property {() => Promise<string|null>} selfChatId  Your own "Message yourself" chat; null when not connected
 * @property {(chatId: string) => Promise<string|null>} [lidForPhone]  Optional; whether a number has WhatsApp (its LID), read-only
 *
 * @typedef {object} Birthday
 * @property {number} id
 * @property {string} name
 * @property {number} month         1-12
 * @property {number} day
 * @property {number|null} year     Birth year, for the age
 * @property {string|null} phone    International format, needed for private messages
 * @property {'group'|'private'} target
 * @property {string|null} sendTime HH:MM, start of the person's own window; null = the shared window
 * @property {string|null} sendTimeEnd HH:MM, end of the person's own window; null = exactly sendTime
 * @property {string|null} message  Own template, null = one of the shared templates
 * @property {string|null} notes
 * @property {boolean} enabled
 *
 * @typedef {object} BirthdaySend
 * @property {number} id
 * @property {number|null} birthdayId
 * @property {string} name
 * @property {number} year
 * @property {'scheduled'|'simulated'|'manual'|'test'} kind
 * @property {string} chatId
 * @property {string} text
 * @property {'sending'|'sent'|'simulated'|'uncertain'|'failed'} status
 * @property {string|null} error
 * @property {string|null} groupId  Shared by the rows of one grouped message
 *
 * @typedef {object} BirthdayRepository  See SqliteBirthdayRepository for the full API.
 * @property {() => Birthday[]} list
 * @property {(id: number) => Birthday|null} get
 * @property {() => {enabled: boolean, simulate: boolean, sendFrom: string, sendTo: string, templates: string[]}} settings
 * @property {(birthdayId: number, year: number, kind?: string) => BirthdaySend|null} findSend
 * @property {(send: object) => BirthdaySend|null} claimSend
 * @property {(id: number, messageId?: string|null) => void} markSent
 * @property {(id: number) => void} markSimulated
 * @property {(id: number, error: string) => void} markUncertain
 * @property {(id: number, error: string) => void} markFailed
 */
export {};
