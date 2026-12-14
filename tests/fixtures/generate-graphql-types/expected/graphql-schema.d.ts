export {}

declare global {
  namespace schema.graphql {
    interface Note {
      id: number
      body: string | null
      author: Author | null
      tags: Array<string> | null
      labels: Array<string | null>
      revisions: Array<string | null> | null
      keywords: Array<string>
    }

    interface Author {
      name: string
    }

    interface NoteInput {
      title: string
      body?: string | null
      tags?: Array<string> | null
      labels: Array<string | null>
    }
  }
}
