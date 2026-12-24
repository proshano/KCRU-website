import { escapeHtml } from './escapeHtml.js'

const BRAND_COLOR = '#4f46e5'
const MUTED_TEXT = '#6b7280'
const DEFAULT_SIGNATURE = 'London Kidney Clinical Research'
const DEFAULT_LINK_LABEL = 'Read more'

/** The address if it is a full https one, otherwise an empty string. */
export function normalizeEmailAddressUrl(value) {
  try {
    const url = new URL(String(value || '').trim())
    return url.protocol === 'https:' && url.hostname.includes('.') ? url.href : ''
  } catch {
    return ''
  }
}

function normalizeMessage(value) {
  return String(value || '').trim()
}

function buildHtmlMessage(message) {
  if (!message) return ''
  const paragraphs = message.split(/\n{2,}/).map((block) =>
    escapeHtml(block).replace(/\n/g, '<br />')
  )
  return paragraphs.map((paragraph) =>
    `<p style="margin: 0 0 12px; color: #111;">${paragraph}</p>`
  ).join('')
}

export function buildCustomNewsletterEmail({
  subscriber,
  subject,
  message,
  manageUrl,
  signature,
  linkUrl,
  linkLabel,
  imageUrl,
}) {
  const recipientName = String(subscriber?.name || '').trim()
  const greeting = recipientName ? `Hi ${recipientName},` : 'Hello,'
  const cleanedSubject = String(subject || '').trim() || 'Newsletter update'
  const cleanedMessage = normalizeMessage(message)
  const footerNote = manageUrl
    ? `Manage preferences: ${manageUrl}`
    : 'You can manage your preferences or unsubscribe at any time.'
  const signatureText = String(signature || '').trim() || DEFAULT_SIGNATURE

  const link = normalizeEmailAddressUrl(linkUrl)
  const label = String(linkLabel || '').trim() || DEFAULT_LINK_LABEL
  const image = normalizeEmailAddressUrl(imageUrl)

  const text = [
    greeting,
    '',
    cleanedMessage,
    '',
    ...(link ? [`${label}: ${link}`, ''] : []),
    footerNote,
    '',
    '--',
    signatureText,
  ].join('\n')

  const manageLink = manageUrl
    ? `<a href="${escapeHtml(manageUrl)}" style="color: ${BRAND_COLOR}; font-weight: 600; text-decoration: none;">Manage preferences</a>`
    : ''

  // Outlook ignores CSS widths, so the picture carries a width attribute as well.
  const picture = image
    ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(cleanedSubject)}" width="560" style="display: block; width: 100%; max-width: 560px; height: auto; border: 0; border-radius: 8px;" />`
    : ''
  const imageBlock = picture
    ? `<div style="margin: 0 0 20px;">${link ? `<a href="${escapeHtml(link)}">${picture}</a>` : picture}</div>`
    : ''
  const linkBlock = link
    ? `<p style="margin: 20px 0;"><a href="${escapeHtml(link)}" style="display: inline-block; background: ${BRAND_COLOR}; border: 1px solid ${BRAND_COLOR}; border-radius: 6px; padding: 11px 20px; color: #ffffff; font-size: 15px; font-weight: 600; text-decoration: none;">${escapeHtml(label)}</a></p>`
    : ''

  const html = `
    <div style="font-family: system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif; font-size: 14px; color: #111; line-height: 1.6; background: #ffffff;">
      ${imageBlock}
      <p style="margin: 0 0 12px;">${escapeHtml(greeting)}</p>
      ${buildHtmlMessage(cleanedMessage)}
      ${linkBlock}
      <p style="margin: 18px 0 6px; font-size: 12px; color: ${MUTED_TEXT};">
        ${
          manageUrl
            ? `Update your email preferences at any time: ${manageLink}`
            : 'You can manage your preferences or unsubscribe at any time.'
        }
      </p>
      <p style="margin: 0; font-size: 12px; color: ${MUTED_TEXT};">${escapeHtml(signatureText)}</p>
    </div>
  `

  return { subject: cleanedSubject, text, html }
}
