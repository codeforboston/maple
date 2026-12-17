/**
 * The research brief the chat agent returns from POST /briefs (chat-agent/src/brief.ts, type
 * Brief). Kept here as a plain type so the site doesn't compile the agent's code.
 */
export type BriefPosition = "support" | "oppose" | "neutral"

export type BriefAction = {
  date: string | null
  branch: string | null
  action: string
}

export type BillBrief = {
  billId: string
  court: number
  title: string | null
  generatedAt: string
  model: string
  cached: boolean
  complete: boolean
  facts: {
    legislationType: string | null
    primarySponsor: string | null
    cosponsors: string[]
    committee: string | null
    pinslip: string | null
    mapleSummary: string | null
    latestAction: BriefAction | null
    recentActions: BriefAction[]
    textAsOf: string | null
    url: string
    mapleUrl: string
  }
  whatItDoes: string[]
  laws: {
    chapter: string
    section: string
    url: string
    status: "found" | "not_found" | "unavailable"
    name: string | null
    isRepealed: boolean
  }[]
  hearings: {
    id: string
    startsAt: string | null
    title: string | null
    committeeCode: string | null
    status: string | null
    agendaTopic: string | null
    videoUrl: string | null
    hasTranscript: boolean
    mapleUrl: string
    url: string
  }[]
  testimony: {
    total: number
    counts: Record<BriefPosition, number>
    byKind: Record<
      "organization" | "legislator" | "individual" | "private",
      number
    >
    conferenceInputs: number
    truncated: boolean
    formLetterGroups: {
      size: number
      position: BriefPosition
      preview: string
    }[]
    themes: {
      theme: string
      position: BriefPosition | "mixed"
      submissions: number
      quote: { text: string; author: string | null } | null
    }[]
  }
  lobbying: {
    total: number
    clients: number
    byPosition: Record<"support" | "oppose" | "neutral" | "none", number>
    filings: {
      clientName: string
      entityName: string
      position: string
      periodStart: string | null
      periodEnd: string | null
      disclosureUrl: string | null
    }[]
  }
  related: {
    id: string
    court: number
    title: string | null
    primarySponsor: string | null
    committee: string | null
    latestAction: string | null
    textSimilarity: number | null
    mapleUrl: string
  }[]
  notes: string[]
  checks: {
    removedSentences: { sentence: string; problems: string[] }[]
    droppedThemes: number
    droppedQuotes: number
  }
}
