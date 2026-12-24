export type ProfileSourceReferenceType = {
  name: string
  url?: string
}

export type ProfileEntryType = {
  id: string
  title: string
  chapter: string
  kind: string
  status: string
  question: string
  text: string
  version: string
  baseDate: string
  weeks: string[]
  relatedQueries: string[]
  sources: ProfileSourceReferenceType[]
  confirmedProgress?: string
}
