import { useTranslation } from "next-i18next"
import { createContext, useContext } from "react"
import { useRouter } from "next/router"
import Image from "react-bootstrap/Image"
import { useMediaQuery } from "usehooks-ts"
import { useAuth } from "./auth"
import { Nav, NavDropdown } from "./bootstrap"
import { useProfile } from "./db"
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
  const router = useRouter()
  const isActive =
    router.asPath.split("?")[0] === href.split("?")[0] ||
    router.pathname === href

  return (
    <Wrap href={href}>
      <NavDropdown.Item
        active={isActive}
        onClick={handleClick}
        className={className}
        {...other}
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
  return (
    <Nav.Item onClick={handleClick}>
      <NavLink
        className={isMobile ? "navLink-primary" : DESKTOP_NAV_ITEM_CLASS}
        href={maple.conferences()}
        // The landing, the explorer and every conference are this section.
        other={{
          active: pathname.startsWith(maple.conferences()),
          ...other
        }}
      >
        {t("navigation.conferences")}
      </NavLink>
    </Nav.Item>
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

/** Testimony in the 21st Century, in the About menu. */
export const NavbarLinkTestimony21stCentury: React.FC<
  React.PropsWithChildren<{
    handleClick?: any
    other?: any
  }>
> = ({ handleClick, other }) => {
  const isMobile = useNavbarIsMobile()
  const { t } = useTranslation("common")
  return (
    <NavbarDropdownLink
      className={isMobile ? "navLink-primary" : ""}
      href="/about/testimony-21st-century"
      handleClick={handleClick}
      other={other}
    >
      {t("navigation.testimonyInThe21stCentury")}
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
