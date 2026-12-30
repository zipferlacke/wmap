//! Abruf für die Web-App (js/services/fetch.js): Das WebView darf fremde Server nur lesen, wenn sie es erlauben (CORS) –
//! Freigabelinks von Clouds und WebDAV tun das nicht. Statt über den WMap-Server geht es hier direkt vom Gerät.
//!
//!   fetch_url { url, method, headers, body, open }  → [Länge des Kopfs, 4 Bytes LE][Kopf als JSON][Inhalt]
//!     Kopf: { status, headers: { klein geschrieben: Wert }, url }   url: nach Weiterleitungen
//!
//! `open` false: Adressen im eigenen Netz sind gesperrt – so holt WMap alles, was von anderen kommt (ein geteilter Link
//! darf nicht auf den Router zeigen). true: die eigene Cloud, auch wenn sie nur zu Hause erreichbar ist.
//! Nur https; höchstens MAX_BYTES; Weiterleitungen nur bei GET, höchstens MAX_HOPS, ohne Anmeldung zu fremden Servern.
//! Erweiterungen kommen hier nicht heran: In ihrem Kasten gibt es keine Verbindung zur App (js/extensions/box.js).
use std::net::IpAddr;
use std::time::Duration;
use ureq::http::{Method, Request, Uri};
use ureq::unversioned::resolver::{DefaultResolver, ResolvedSocketAddrs, Resolver};
use ureq::unversioned::transport::{DefaultConnector, NextTimeout};

const MAX_BYTES: u64 = 30 * 1024 * 1024;
const MAX_HOPS: usize = 5;
const METHODS: [&str; 7] = ["GET", "PROPFIND", "PUT", "MKCOL", "MOVE", "DELETE", "POST"];

/// Gehört die Adresse ins Internet? (nicht: dieses Gerät, Heimnetz, reservierte Bereiche)
pub fn is_public(ip: IpAddr) -> bool {
  match ip {
    IpAddr::V4(a) => {
      let [x, y, z, _] = a.octets();
      !(a.is_private() || a.is_loopback() || a.is_link_local() || a.is_unspecified() || a.is_broadcast() || a.is_documentation()
        || x == 0 || x >= 224 || (x == 100 && (64..128).contains(&y)) || (x == 192 && y == 0 && z == 0) || (x == 198 && (18..20).contains(&y)))
    }
    IpAddr::V6(a) => {
      let s = a.segments();
      if let Some(v4) = a.to_ipv4() {
        return is_public(IpAddr::V4(v4));
      }
      // fc00::/7 eigenes Netz, fe80::/10 Kabel, ff00::/8 Gruppen, 64:ff9b:: und 2002:: verpacken IPv4, 2001:db8 Beispiele
      !((s[0] & 0xfe00) == 0xfc00 || (s[0] & 0xffc0) == 0xfe80 || s[0] >= 0xff00 || s[0] == 0x64 || s[0] == 0x2002 || (s[0] == 0x2001 && s[1] == 0xdb8))
    }
  }
}

/// Fragt den Namen wie üblich ab und lässt nur Adressen im Internet durch – die Verbindung nimmt genau diese
#[derive(Debug)]
struct Guard {
  inner: DefaultResolver,
  open: bool,
}
impl Resolver for Guard {
  fn resolve(&self, uri: &Uri, config: &ureq::config::Config, timeout: NextTimeout) -> Result<ResolvedSocketAddrs, ureq::Error> {
    let found = self.inner.resolve(uri, config, timeout)?;
    if !self.open && found.iter().any(|a| !is_public(a.ip())) {
      return Err(ureq::Error::HostNotFound);
    }
    Ok(found)
  }
}

pub fn fetch(url: &str, method: &str, headers: &[(String, String)], body: Option<Vec<u8>>, open: bool) -> Result<Vec<u8>, String> {
  if !METHODS.contains(&method) {
    return Err("method".into());
  }
  let config = ureq::Agent::config_builder()
    .timeout_global(Some(Duration::from_secs(60)))
    .http_status_as_error(false)
    .https_only(true)
    .max_redirects(0)
    .allow_non_standard_methods(true)
    .user_agent(concat!("WMap/", env!("CARGO_PKG_VERSION"), " (+https://wuefl.de/wmap)"))
    .build();
  let agent = ureq::Agent::with_parts(config, DefaultConnector::default(), Guard { inner: DefaultResolver::default(), open });
  let mut at: Uri = url.parse().map_err(|_| "address".to_string())?;
  let first = at.authority().map(|a| a.to_string());
  let verb = Method::from_bytes(method.as_bytes()).map_err(|_| "method".to_string())?;
  for _ in 0..=MAX_HOPS {
    if at.scheme_str() != Some("https") || at.host().is_none() || at.authority().is_some_and(|a| a.as_str().contains('@')) {
      return Err("address".into());
    }
    let mut req = Request::builder().method(verb.clone()).uri(at.clone());
    for (k, v) in headers {
      // Weitergeleitet zu einem anderen Server: Zugangsdaten bleiben hier
      if at.authority().map(|a| a.to_string()) == first || k.eq_ignore_ascii_case("accept") {
        req = req.header(k.as_str(), v.as_str());
      }
    }
    let req = req.body(body.clone().unwrap_or_default()).map_err(|_| "header".to_string())?;
    let mut res = agent.run(req).map_err(|e| format!("offline: {e}"))?;
    let status = res.status().as_u16();
    if method == "GET" && matches!(status, 301 | 302 | 303 | 307 | 308) {
      let to = res.headers().get("location").and_then(|l| l.to_str().ok()).ok_or("redirect")?;
      at = join(&at, to).ok_or("redirect")?;
      continue;
    }
    let mut head = serde_json::Map::new();
    for (k, v) in res.headers() {
      if let Ok(v) = v.to_str() {
        head.insert(k.as_str().to_string(), v.into());
      }
    }
    let data = res.body_mut().with_config().limit(MAX_BYTES).read_to_vec().map_err(|e| match e {
      ureq::Error::BodyExceedsLimit(_) => "large".to_string(),
      e => format!("offline: {e}"),
    })?;
    let head = serde_json::json!({ "status": status, "headers": head, "url": at.to_string() }).to_string().into_bytes();
    let mut out = Vec::with_capacity(4 + head.len() + data.len());
    out.extend((head.len() as u32).to_le_bytes());
    out.extend(head);
    out.extend(data);
    return Ok(out);
  }
  Err("redirect".into())
}

/// Ziel einer Weiterleitung: ganze Adresse, „//server/…“, „/pfad“ oder neben der jetzigen
fn join(from: &Uri, to: &str) -> Option<Uri> {
  let to = to.split('#').next()?;
  let server = from.authority()?;
  let full = if to.contains("://") {
    to.to_string()
  } else if let Some(rest) = to.strip_prefix("//") {
    format!("https://{rest}")
  } else if to.starts_with('/') {
    format!("https://{server}{to}")
  } else {
    let dir = from.path().rsplit_once('/').map_or("", |(d, _)| d);
    format!("https://{server}{dir}/{to}")
  };
  full.parse().ok()
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn only_public_addresses() {
    for a in ["127.0.0.1", "10.0.0.5", "192.168.178.1", "172.20.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fd12::1", "fe80::1", "ff02::1", "::ffff:192.168.0.1", "64:ff9b::a00:1", "2002:a00:1::"] {
      assert!(!is_public(a.parse().unwrap()), "{a}");
    }
    for a in ["8.8.8.8", "100.128.0.1", "172.32.0.1", "2a01:4f8::1", "::ffff:8.8.8.8"] {
      assert!(is_public(a.parse().unwrap()), "{a}");
    }
  }

  #[test]
  fn refuses() {
    let get = |u: &str, open| fetch(u, "GET", &[], None, open).unwrap_err();
    assert_eq!(get("http://example.org/", false), "address");
    assert_eq!(get("https://anna:geheim@example.org/", false), "address");
    assert_eq!(get("file:///etc/passwd", true), "address");
    assert_eq!(fetch("https://example.org/", "TRACE", &[], None, false).unwrap_err(), "method");
    assert!(get("https://127.0.0.1/", false).starts_with("offline: host not found"));
    assert!(get("https://localhost/", false).starts_with("offline: host not found"));
    // Mit `open` wird es wirklich versucht (hier hört nur niemand)
    assert!(!get("https://127.0.0.1:1/", true).contains("host not found"));
  }

  #[test]
  fn joins() {
    let at: Uri = "https://a.de/x/y?z=1".parse().unwrap();
    for (to, want) in [("https://b.de/q", "https://b.de/q"), ("//b.de/q", "https://b.de/q"), ("/q?a=1#f", "https://a.de/q?a=1"), ("q", "https://a.de/x/q")] {
      assert_eq!(join(&at, to).unwrap().to_string(), want);
    }
  }
}
