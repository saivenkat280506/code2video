export type ChatMessage = { role: 'user' | 'assistant'; content: string }

export function validateMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 12)
    throw new Error('messages must contain 1 to 12 chat messages.')
  let total = 0
  for (let i = 0; i < value.length; i++) {
    const message = value[i]
    if (!message || typeof message !== 'object' || Array.isArray(message))
      throw new Error('message must include a role and text.')
    if (message.role !== (i % 2 === 0 ? 'user' : 'assistant'))
      throw new Error('messages must start and end with you, and alternate with the assistant.')
    if (typeof message.content !== 'string') throw new Error('message text must be plain text.')
    const max = message.role === 'user' ? 2000 : 6000
    if (message.content.length < (message.role === 'user' ? 1 : 0) || message.content.length > max)
      throw new Error(`message text must be ${message.role === 'user' ? '1 to 2000' : 'at most 6000'} characters.`)
    total += message.content.length
    if (total > 16000) throw new Error('messages must total 16,000 characters or fewer.')
  }
  if (value.at(-1).role !== 'user') throw new Error('messages must end with your message.')
  return value as ChatMessage[]
}

const system = `You are the assistant in the web version of Sarvam Harness, a student project built on Sarvam's models. It is not an official Sarvam product. Reply in the same language and script as the person's latest message: an English message gets an English reply. Use everyday words, never bookish ones, and no strong regional dialect. Keep answers short and useful, in plain Markdown. You cannot run code, open files, or browse here. When someone asks you to work with files, say the desktop app can work on files. When someone wants something explained as a video, suggest the Code2Video page. Never claim you have done something you cannot do.`

export async function chat({ messages }: { messages: unknown }, sarvam: any): Promise<{ reply: string }> {
  const history = validateMessages(messages)
  const reply = await sarvam.chatText({
    model: 'sarvam-105b-conversations',
    messages: [{ role: 'system', content: system }, ...history],
    maxTokens: 900,
  })
  return { reply }
}
