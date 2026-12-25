import { useTranslation } from "next-i18next"
import { Children, type ReactNode } from "react"
import ReactMarkdown from "react-markdown"
import styled from "styled-components"
import { flags } from "components/featureFlags"
import { legislatureMemberUrl } from "components/links"
import { external, MAPLE_SITE } from "./links"

/** Paragraphs, bold, links and short bullet lists only. Anything else is unwrapped to plain text. */
export const ALLOWED_ELEMENTS = ["p", "strong", "a", "ul", "li"]
export const MAX_LIST_ITEMS = 5

const Prose = styled.div`
  color: var(--maple-text-body);
  font-size: 1.02rem;
  line-height: 1.62;

  p,
  ul {
    margin: 0 0 12px;
    max-width: 68ch;
  }

  strong {
    color: var(--maple-text-strong);
  }

  a {
    color: var(--maple-brand-primary);
    text-underline-offset: 3px;
  }

  a:focus-visible {
    outline: 3px solid var(--maple-chat-focus);
    outline-offset: 2px;
    border-radius: var(--maple-radius-sm);
  }
`

const Incomplete = styled.span`
  color: var(--maple-text-muted);
  font-style: italic;
`

export function CappedList({ children }: { children?: ReactNode }) {
  // react-markdown passes "\n" text nodes between items; count only the items.
  const items = Children.toArray(children).filter(c => typeof c !== "string")
  return <ul>{items.slice(0, MAX_LIST_ITEMS)}</ul>
}

/** The answer as screen readers should hear it: link text without URLs, no ** or list markers. */
export const plainText = (md: string) =>
  md
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*|__/g, "")
    .replace(/^\s*[-*]\s+/gm, "")

export const isBillPath = (href?: string) =>
  !!href && /^\/bills\/\d+\/[A-Z0-9]+$/.test(href)

/** The MAPLE pages the chat's tools return links to. */
const MAPLE_PATHS = [
  /^\/bills\/\d+\/[A-Z0-9]+$/,
  /^\/conferences\/\d+\/[a-z0-9-]+$/,
  /^\/hearing\/\d+$/,
  /^\/legislators\/\d+\/[A-Za-z0-9_]+$/,
  /^\/lobbying\/bills\/\d+\/[A-Z0-9]+$/,
  /^\/submit-testimony\?billId=[A-Z0-9]+&court=\d+&step=position$/,
  /^\/writing-effective-testimony$/
]

export const isMaplePath = (href?: string) =>
  !!href && MAPLE_PATHS.some(p => p.test(href))

/** The member code in a link to a MAPLE legislator page. */
const legislatorCode = (href?: string) =>
  href?.match(/^\/legislators\/\d+\/([A-Za-z0-9_]+)$/)?.[1]

/** The legislature's own pages (a bill, a hearing, a legislator's profile, its address lookup). */
export const isLegislaturePage = (href?: string) =>
  !!href && /^https:\/\/malegislature\.gov\/[A-Za-z0-9/_-]+$/.test(href)

/** Only MAPLE's own pages and the legislature's, never a URL the model copied from third-party text. */
export function BillLinkOnly({
  href,
  children
}: {
  href?: string
  children?: ReactNode
}) {
  // The chat's tools link a legislator to their MAPLE page, which is behind
  // the `legislators` flag (pages/legislators/[court]/[memberCode].tsx sends
  // readers to the 404 page while it is off). Until those pages are public,
  // the link goes to the legislature's page for the member.
  const member = legislatorCode(href)
  if (member && !flags().legislators)
    return (
      <a href={legislatureMemberUrl(member)} {...external}>
        {children}
      </a>
    )
  if (isMaplePath(href))
    return (
      <a href={MAPLE_SITE + href} {...external}>
        {children}
      </a>
    )
  if (isLegislaturePage(href))
    return (
      <a href={href} {...external}>
        {children}
      </a>
    )
  return <>{children}</>
}

export function AnswerMarkdown({
  text,
  incomplete = false
}: {
  text: string
  incomplete?: boolean
}) {
  const { t } = useTranslation("chat")
  return (
    <Prose>
      <ReactMarkdown
        allowedElements={ALLOWED_ELEMENTS}
        unwrapDisallowed
        components={{
          ul: ({ node: _node, ...props }) => <CappedList {...props} />,
          a: ({ node: _node, href, children }) => (
            <BillLinkOnly href={href}>{children}</BillLinkOnly>
          )
        }}
      >
        {text}
      </ReactMarkdown>
      {incomplete && <Incomplete>{t("answer.incomplete")}</Incomplete>}
    </Prose>
  )
}
