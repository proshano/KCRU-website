import { getCachedPublicationsDisplay } from '@/lib/publicationsDisplay'
import { getPublicationYearDetails } from '@/lib/publicationYearDetails'

export const revalidate = 3600

export async function generateStaticParams() {
  const { years } = await getCachedPublicationsDisplay()
  return years.filter(year => /^\d{4}$/.test(year)).map(year => ({ year }))
}

export async function GET(_request, { params }) {
  const { year } = await params
  if (!/^\d{4}$/.test(year)) return new Response(null, { status: 404 })

  const { byYear } = await getCachedPublicationsDisplay()
  if (!byYear[year]) return new Response(null, { status: 404 })
  return Response.json(getPublicationYearDetails(byYear[year]))
}
