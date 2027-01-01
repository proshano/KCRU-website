import { PUBLISHED_RECORD_FILTER } from './privateRecords.js'
import { writeClient } from './sanity.js'

/**
 * The contact form's reasons, each with the address its messages go to. The record is private
 * (lib/privateRecords.js), so this read needs the token. Never pass the addresses to the page.
 */
export function fetchContactRouting() {
  return writeClient.fetch(`
    *[_type == "contactRouting" && ${PUBLISHED_RECORD_FILTER}][0] {
      options[] {
        key,
        label,
        description,
        email,
        showOceanLink,
        oceanUrl,
        messagePlaceholder,
        successMessage
      }
    }
  `)
}
