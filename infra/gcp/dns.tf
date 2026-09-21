# Delegated zone for the PDS. The parent mapletestimony.org zone is the Cloud
# DNS zone the infra/gcp/dns root owns in digital-testimony-prod; the
# delegation is ONE NS record there, pointing at this zone's name servers
# (parent_ns below). Until the parent zone is authoritative
# (infra/gcp/dns/README.md) this zone is inert: nothing
# resolves, Caddy's HTTP-01 challenge cannot complete, and the PDS is
# unreachable over TLS.
resource "google_dns_managed_zone" "pds" {
  name        = "atproto-pds"
  dns_name    = "${var.pds_hostname}."
  description = "Delegated zone for the atproto PDS (parent NS record: google_dns_record_set.parent_ns)"

  # dns_name forces replacement, and pds_hostname is apply-once (it is in the
  # DID document of every account this PDS has created). parent_ns below would
  # follow a recreated zone's new name servers, but resolvers hold the old set
  # for its 1h TTL, and the hostname itself must not change. Same rule as the
  # data disk: destroying this is its own reviewed change.
  lifecycle {
    prevent_destroy = true
  }
}

resource "google_dns_record_set" "pds_a" {
  managed_zone = google_dns_managed_zone.pds.name
  name         = google_dns_managed_zone.pds.dns_name
  type         = "A"
  ttl          = 300
  rrdatas      = [google_compute_address.pds.address]
}

# The parent zone, looked up rather than copied: infra/gcp/dns owns it, in the
# prod project for every environment, and applies first. A plan fails here if
# it is missing. Reading it needs dns.reader in that project (the CI planner's
# grant in iam.tf); writing the record below needs dns.admin. The other
# project is reached through `project` alone; no provider alias.
locals {
  parent_zone = { project = "digital-testimony-prod", name = "mapletestimony-org" }
}

data "google_dns_managed_zone" "parent" {
  project = local.parent_zone.project
  name    = local.parent_zone.name
}

# The delegation, in the parent zone.
resource "google_dns_record_set" "parent_ns" {
  project      = data.google_dns_managed_zone.parent.project
  managed_zone = data.google_dns_managed_zone.parent.name
  name         = google_dns_managed_zone.pds.dns_name
  type         = "NS"
  ttl          = 3600 # delegations are stable; 1h keeps resolver churn down
  rrdatas      = google_dns_managed_zone.pds.name_servers

  lifecycle {
    precondition {
      condition     = endswith(google_dns_managed_zone.pds.dns_name, ".${data.google_dns_managed_zone.parent.dns_name}")
      error_message = "pds_hostname must be a subdomain of the parent zone ${data.google_dns_managed_zone.parent.dns_name}"
    }
  }
}

# MAPLE's handle, published in DNS so it resolves without a certificate for
# the handle's own hostname. Both values come from the committed identity spec
# (services/atproto-identity), so the DID is never typed a second time: the
# record appears on the first apply after genesis writes the DID back to the
# spec. No spec for this environment, or none minted yet: no record.
locals {
  identity_spec   = "${path.module}/../identity/${var.env}.json"
  identity        = jsondecode(fileexists(local.identity_spec) ? file(local.identity_spec) : "{}")
  identity_did    = lookup(local.identity, "did", "")
  identity_handle = lookup(local.identity, "handle", "")
}

resource "google_dns_record_set" "handle" {
  count = local.identity_did == "" ? 0 : 1

  managed_zone = google_dns_managed_zone.pds.name
  name         = "_atproto.${local.identity_handle}."
  type         = "TXT"
  ttl          = 300
  rrdatas      = ["\"did=${local.identity_did}\""]

  lifecycle {
    precondition {
      condition     = endswith("${local.identity_handle}.", google_dns_managed_zone.pds.dns_name)
      error_message = "the handle in ${local.identity_spec} must sit inside the PDS zone ${google_dns_managed_zone.pds.dns_name}"
    }
  }
}
