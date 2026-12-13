
interface MailtoParts {
  to: string
  subject?: string
  body?: string
}

export function buildMailtoHref({ to, subject, body }: MailtoParts): string {
  const params: string[] = []
  if (subject) params.push(`subject=${encodeURIComponent(subject)}`)
  if (body) params.push(`body=${encodeURIComponent(body)}`)
  return `mailto:${to}${params.length ? `?${params.join('&')}` : ''}`
}
