import { faStar } from "@fortawesome/free-solid-svg-icons"
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome"
import { useTranslation } from "next-i18next"
import { createContext, useContext } from "react"
import { useRouter } from "next/router"
import Image from "react-bootstrap/Image"
import styled from "styled-components"
import { useMediaQuery } from "usehooks-ts"
import { conferenceName } from "../functions/src/shared"
import { useAuth } from "./auth"
import { Dropdown, Nav, NavDropdown, Spinner } from "./bootstrap"
import { useProfile } from "./db"
import {
  type Conference,
  useConferencesTakingTestimony
} from "./db/conferences"
import { useMyLegislators } from "./conference/hooks"
import { NavLink } from "./Navlink"
import { maple, Wrap } from "./links"
import { BetaTag } from "./shared/CommonComponents"

// No py-1: its !important would undo the items' taller padding
// (styles/globals.css).
export const DESKTOP_NAV_ITEM_CLASS = "desktop-navbar-link px-3 py-2"

/**
 * Whether the navbar is in its mobile (hamburger) layout, at 768px and below.
 * MainNavbar provides it; outside the navbar, the width decides.
 */
export const NavbarMobileContext = createContext<boolean | null>(null)

const useNavbarIsMobile = () => {
  const fromNavbar = useContext(NavbarMobileContext)
  const narrow = useMediaQuery("(max-width: 768px)")
  return fromNavbar ?? narrow
}

const NavbarDropdownLink: React.FC<
  React.PropsWithChildren<{
    href: string
    handleClick?: any
    className?: string
    other?: any
  }>
> = ({ href, handleClick, className, children, other }) => {
  return (
    <Wrap href={href}>
      {/* Never highlighted as the current page, as the bar's own links
          aren't. */}
      <NavDropdown.Item
        onClick={handleClick}
        className={className}
        {...other}
        active={false}
      >
        {children}
      </NavDropdown.Item>
    </Wrap>
  )
}

const NavbarDropdownAction: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    className?: string
    other?: any
  }>
> = ({ handleClick, className, children, other }) => (
  <NavDropdown.Item
    as="button"
    type="button"
    onClick={handleClick}
    className={className}
    {...other}
  >
    {children}
  </NavDropdown.Item>
)

export const Avatar = () => {
  const { t } = useTranslation("profile")
  const result = useProfile()
  let isOrg = result?.profile?.role === "organization"

  const kind = isOrg ? "org" : "individual"

  // The blue icon, for the neutral bar, where styles/globals.css shows it
  // (navbar-avatar-dark), as it does the logo.
  return (
    <Image
      className="navbar-avatar-dark"
      src={`/profile-${kind}-blue.svg`}
      alt={t("profileMenu")}
      width="35"
      height="35"
    />
  )
}

export const NavbarLinkAiTools: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  return (
    <NavbarDropdownLink
      className={isMobile ? "navLink-primary" : ""}
      href="/learn/ai-tools"
      handleClick={handleClick}
      other={other}
    >
      {t("navigation.aiTools")}
    </NavbarDropdownLink>
  )
}

export const NavbarLinkBills: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  return (
    <Nav.Item onClick={handleClick}>
      <NavLink
        className={isMobile ? "navLink-primary" : DESKTOP_NAV_ITEM_CLASS}
        href="/bills"
        {...other}
      >
        {t("navigation.bills")}
      </NavLink>
    </Nav.Item>
  )
}

export const NavbarLinkAskMaple: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  return (
    <Nav.Item onClick={handleClick}>
      <NavLink
        className={isMobile ? "navLink-primary" : DESKTOP_NAV_ITEM_CLASS}
        href="/chat"
        {...other}
      >
        {t("navigation.askMaple")}
      </NavLink>
    </Nav.Item>
  )
}

export const NavbarLinkLobbying: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
    /** In the Browse More menu (components/Navbar.tsx) rather than on the
     * bar. */
    dropdown?: boolean
  }>
> = ({ handleClick, other, dropdown = false }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  const { pathname } = useRouter()
  if (dropdown) {
    return (
      <NavbarDropdownLink
        href="/lobbying"
        handleClick={handleClick}
        other={{ active: pathname.startsWith("/lobbying"), ...other }}
      >
        {t("navigation.lobbying")}
        {/* BETA in the menu only, where there is room for it; the bar keeps
            its links plain. */}
        <BetaTag>{t("beta_feature")}</BetaTag>
      </NavbarDropdownLink>
    )
  }
  return (
    <Nav.Item onClick={handleClick}>
      <NavLink
        className={isMobile ? "navLink-primary" : DESKTOP_NAV_ITEM_CLASS}
        href="/lobbying"
        {...other}
      >
        {t("navigation.lobbying")}
      </NavLink>
    </Nav.Item>
  )
}

export const NavbarLinkBallotQuestions: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  return (
    <Nav.Item onClick={handleClick}>
      <NavLink
        className={isMobile ? "navLink-primary" : DESKTOP_NAV_ITEM_CLASS}
        href="/ballotQuestions"
        {...other}
      >
        {t("navigation.ballotQuestions")}
      </NavLink>
    </Nav.Item>
  )
}

/** Beside the menu, an arrow pointing back at the star, while the pointer is
 * on its row: which of the reader's legislators is on the committee, in blue
 * as the site's tooltips are (styles/bootstrap.scss), with less padding, and
 * in Lexend. */
const StarTip = styled.span`
  position: absolute;
  top: 50%;
  /* Past the row's 1rem of padding, the menu's edge and the arrow. */
  left: calc(100% + 1rem + 9px);
  transform: translateY(-50%);
  z-index: 1;
  padding: 0.375rem 0.625rem;
  border-radius: var(--bs-border-radius);
  background: var(--maple-brand-primary);
  color: #fff;
  font-family: var(--maple-font-heading);
  font-size: 0.875rem;
  font-weight: 400;
  line-height: 1.3;
  /* On two lines, broken where its words are (common.json). */
  white-space: pre;
  text-align: center;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.15s linear;

  &::before {
    content: "";
    position: absolute;
    top: 50%;
    right: 100%;
    transform: translateY(-50%);
    border: 6px solid transparent;
    border-left-width: 0;
    border-right-color: var(--maple-brand-primary);
  }

  .dropdown-item:hover & {
    opacity: 1;
  }

  /* In the hamburger menu there is no room to the right: over the star,
     without the arrow. */
  @media (max-width: 768px) {
    top: auto;
    bottom: calc(100% + 6px);
    left: auto;
    right: -6px;
    transform: none;
    &::before {
      display: none;
    }
  }
`

/** A conference's name, and at the row's far right its star (YoursStar),
 * centred on the name's line, so the stars stand in a column. */
const NameRow = styled.span`
  display: flex;
  align-items: center;
  gap: 0.75rem;
`

/** At the far right of a conference the reader's own legislator sits on:
 * the gold star the committee's photos give them (Conferees.tsx). */
const YoursStar = styled.span`
  position: relative;
  display: inline-flex;
  margin-left: auto;
  font-size: 0.75em;
  color: #ecb72e;
`

/** Which of the reader's legislators (their codes, `mine`) sit on `c`, as
 * the star's words, or nothing where neither does. */
const yoursOn = (c: Conference, mine: Set<string>) => {
  const on = c.conferees.filter(m => mine.has(m.memberCode))
  return on.length > 1
    ? "navigation.bothLegislatorsOnCommittee"
    : on[0]?.branch === "Senate"
    ? "navigation.yourSenatorOnCommittee"
    : on[0]
    ? "navigation.yourRepresentativeOnCommittee"
    : undefined
}

/** A conference in the Conference Committees menu: its name, with a star
 * where the reader's own legislator is on it. */
const ConferenceItem = ({ c, mine }: { c: Conference; mine: Set<string> }) => {
  const { t } = useTranslation("common")
  const yours = yoursOn(c, mine)
  return (
    <NameRow>
      {conferenceName(c)}
      {yours && (
        <YoursStar role="img" aria-label={t(yours)}>
          <FontAwesomeIcon icon={faStar} />
          <StarTip aria-hidden>{t(yours)}</StarTip>
        </YoursStar>
      )}
    </NameRow>
  )
}

export const NavbarLinkConferences: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
    /** In the Browse More menu (components/Navbar.tsx) rather than on the
     * bar. */
    dropdown?: boolean
  }>
> = ({ handleClick, other, dropdown = false }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  const { pathname } = useRouter()
  const taking = useConferencesTakingTestimony()
  const mine = useMyLegislators()
  if (dropdown) {
    return (
      <NavbarDropdownLink
        href={maple.conferences()}
        handleClick={handleClick}
        other={{ active: pathname.startsWith(maple.conferences()), ...other }}
      >
        {t("navigation.conferences")}
        <BetaTag>{t("beta_feature")}</BetaTag>
      </NavbarDropdownLink>
    )
  }
  // Always a menu, as Learn and About are: the conferences taking testimony,
  // a spinner while they are being read, or a line saying none is or that
  // they couldn't be read; then the Conference Committees page.
  const items = (
    <>
      {taking === undefined ? (
        <NavDropdown.ItemText>
          <Spinner
            as="span"
            animation="border"
            size="sm"
            role="status"
            aria-hidden
          />
          <span className="visually-hidden">{t("loading.inProgress")}</span>
        </NavDropdown.ItemText>
      ) : taking?.length ? (
        taking.map(c => (
          <NavbarDropdownLink
            key={c.id}
            href={maple.conference(c)}
            handleClick={handleClick}
          >
            <ConferenceItem c={c} mine={mine} />
          </NavbarDropdownLink>
        ))
      ) : (
        <NavDropdown.ItemText>
          {t(
            taking
              ? "navigation.noConferencesTaking"
              : "navigation.conferencesNotLoaded"
          )}
        </NavDropdown.ItemText>
      )}
      <NavDropdown.Divider />
      <NavbarDropdownLink href={maple.conferences()} handleClick={handleClick}>
        {t("navigation.aboutConferences")}
      </NavbarDropdownLink>
    </>
  )
  if (isMobile)
    return (
      <NavDropdown
        className="navLink-primary"
        title={t("navigation.conferences")}
      >
        {items}
      </NavDropdown>
    )
  return (
    <Dropdown>
      <Dropdown.Toggle variant="light" className={DESKTOP_NAV_ITEM_CLASS}>
        {t("navigation.conferences")}
      </Dropdown.Toggle>
      <Dropdown.Menu>{items}</Dropdown.Menu>
    </Dropdown>
  )
}

export const NavbarLinkHearings: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
    /** In the Browse More menu (components/Navbar.tsx) rather than on the
     * bar. */
    dropdown?: boolean
  }>
> = ({ handleClick, other, dropdown = false }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  if (dropdown) {
    return (
      <NavbarDropdownLink
        href="/hearings"
        handleClick={handleClick}
        other={other}
      >
        {t("navigation.hearings")}
      </NavbarDropdownLink>
    )
  }
  return (
    <Nav.Item onClick={handleClick}>
      <NavLink
        className={isMobile ? "navLink-primary" : DESKTOP_NAV_ITEM_CLASS}
        href="/hearings"
        {...other}
      >
        {t("navigation.hearings")}
      </NavLink>
    </Nav.Item>
  )
}

export const NavbarLinkEditProfile: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
    tab: string
    dropdown?: boolean
  }>
> = ({ handleClick, other, tab, dropdown = false }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth", "profile"])
  const href =
    tab == "navigation.editProfile"
      ? "/edit-profile/about-you"
      : "/edit-profile/following"

  if (dropdown && !isMobile) {
    return (
      <NavbarDropdownLink href={href} handleClick={handleClick} other={other}>
        {t(tab)}
      </NavbarDropdownLink>
    )
  }

  return (
    <Nav.Item onClick={handleClick}>
      <NavLink
        className={isMobile ? "navLink-primary" : ""}
        href={href}
        {...other}
      >
        {t(tab)}
      </NavLink>
    </Nav.Item>
  )
}

export const NavbarLinkEffective: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  return (
    <NavbarDropdownLink
      className={isMobile ? "navLink-primary" : ""}
      href="/learn/testimony"
      handleClick={handleClick}
      other={other}
    >
      {t("navigation.aboutTestimony")}
    </NavbarDropdownLink>
  )
}

/** The Policies landing page, in the About menu. */
export const NavbarLinkPolicies: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation("footer")
  return (
    <NavbarDropdownLink
      className={isMobile ? "navLink-primary" : ""}
      href="/policies"
      handleClick={handleClick}
      other={other}
    >
      {t("headers.policies")}
    </NavbarDropdownLink>
  )
}

export const NavbarLinkFAQ: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  return (
    <NavbarDropdownLink
      className={isMobile ? "navLink-primary" : ""}
      href="/about/faq-page"
      handleClick={handleClick}
      other={other}
    >
      {t("navigation.faq")}
    </NavbarDropdownLink>
  )
}

export const NavbarLinkGoals: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  return (
    <NavbarDropdownLink
      className={isMobile ? "navLink-primary" : ""}
      href="/about/mission-and-goals"
      handleClick={handleClick}
      other={other}
    >
      {t("navigation.missionAndGoals")}
    </NavbarDropdownLink>
  )
}

export const NavbarLinkLogo: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  return (
    <div
      className={
        isMobile ? "" : "align-items-center justify-content-start me-3"
      }
      onClick={handleClick}
    >
      <NavLink className={isMobile ? "" : "py-0 px-2"} href="/" {...other}>
        {/* The neutral bar's logo, which styles/globals.css shows there
            (navbar-logo-dark). */}
        <Image
          src="/logo-ple-neutral-bg.svg"
          alt={t("navigation.logo")}
          className={`navbar-logo navbar-logo-dark ${isMobile ? "w-100" : ""}`}
          width={isMobile ? "60" : "80"}
          height={isMobile ? "60" : "80"}
        />
      </NavLink>
    </div>
  )
}

export const NavbarLinkNewsfeed: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth", "profile"])
  return (
    <Nav.Item onClick={handleClick}>
      <NavLink
        className={isMobile ? "navLink-primary" : DESKTOP_NAV_ITEM_CLASS}
        href="/newsfeed"
        {...other}
      >
        {t("navigation.newsfeed")}
      </NavLink>
    </Nav.Item>
  )
}

export const NavbarLinkProcess: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  return (
    <NavbarDropdownLink
      className={isMobile ? "navLink-primary" : ""}
      href="/learn/legislative-process"
      handleClick={handleClick}
      other={other}
    >
      {t("navigation.legislativeProcess")}
    </NavbarDropdownLink>
  )
}

export const NavbarLinkSignOut: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
    dropdown?: boolean
  }>
> = ({ handleClick, other, dropdown = false }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])

  if (dropdown && !isMobile) {
    return (
      <NavbarDropdownAction handleClick={handleClick} other={other}>
        {t("navigation.signOut")}
      </NavbarDropdownAction>
    )
  }

  return (
    <Nav.Item>
      <button
        type="button"
        onClick={handleClick}
        // px-0 rather than p-0: no side padding, so it lines up with the
        // links above it, but their padding above and below, so it is spaced
        // as they are.
        className={`nav-link border-0 bg-transparent px-0 ${
          isMobile ? "navLink-primary" : ""
        }`}
        {...other}
      >
        {t("navigation.signOut")}
      </button>
    </Nav.Item>
  )
}

export const NavbarLinkSupport: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  return (
    <NavbarDropdownLink
      className={isMobile ? "navLink-primary" : ""}
      href="/about/support-maple"
      handleClick={handleClick}
      other={other}
    >
      {t("navigation.supportMaple")}
    </NavbarDropdownLink>
  )
}

export const NavbarLinkTeam: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  return (
    <NavbarDropdownLink
      className={isMobile ? "navLink-primary" : ""}
      href="/about/our-team"
      handleClick={handleClick}
      other={other}
    >
      {t("navigation.team")}
    </NavbarDropdownLink>
  )
}

export const NavbarLinkTestimony: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
    /** In the Browse More menu (components/Navbar.tsx) rather than on the
     * bar. */
    dropdown?: boolean
  }>
> = ({ handleClick, other, dropdown = false }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  if (dropdown) {
    return (
      <NavbarDropdownLink
        href="/testimony"
        handleClick={handleClick}
        other={other}
      >
        {t("navigation.testimony")}
      </NavbarDropdownLink>
    )
  }
  return (
    <Nav.Item onClick={handleClick}>
      <NavLink
        className={isMobile ? "navLink-primary" : DESKTOP_NAV_ITEM_CLASS}
        href="/testimony"
        {...other}
      >
        {t("navigation.testimony")}
      </NavLink>
    </Nav.Item>
  )
}

export const NavbarLinkViewProfile: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
    dropdown?: boolean
  }>
> = ({ handleClick, other, dropdown = false }) => {
  const { user } = useAuth()
  const userLink = "/profile?id=" + user?.uid
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])

  if (dropdown && !isMobile) {
    return (
      <NavbarDropdownLink
        href={userLink}
        handleClick={handleClick}
        other={other}
      >
        {t("navigation.viewProfile")}
      </NavbarDropdownLink>
    )
  }

  return (
    <NavLink
      className={isMobile ? "navLink-primary" : ""}
      handleClick={handleClick}
      href={userLink}
      {...other}
    >
      {t("navigation.viewProfile")}
    </NavLink>
  )
}

export const NavbarLinkWhyUse: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  return (
    <NavbarDropdownLink
      className={isMobile ? "navLink-primary" : ""}
      href="/why-use-maple/for-individuals"
      handleClick={handleClick}
      other={other}
    >
      {t("navigation.whyUseMaple")}
    </NavbarDropdownLink>
  )
}

export const NavbarLinkInTheNews: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation(["common", "auth"])
  return isMobile ? (
    <NavDropdown.Item onClick={handleClick}>
      <NavLink className="navLink-primary" href="/about/in-the-news" {...other}>
        {t("navigation.inTheNews")}
      </NavLink>
    </NavDropdown.Item>
  ) : (
    <NavbarDropdownLink
      href="/about/in-the-news"
      handleClick={handleClick}
      other={other}
    >
      {t("navigation.inTheNews")}
    </NavbarDropdownLink>
  )
}
