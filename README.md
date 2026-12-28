# moneta-web

Web client for the [moneta](https://github.com/NidavellirMetal/moneta-engine) personal ledger. It is a React application that calls the engine HTTP API. The contract is the [engine v0.4.0 OpenAPI document](https://github.com/NidavellirMetal/moneta-engine/releases/download/v0.4.0/openapi.json), stored at `vendor/moneta/openapi.json` and pinned by release and digest in `vendor/moneta/contract.lock.json`.

## Run

```bash
npm ci
npm run dev
```

The dev server is Vite. The engine is a separate process. This repository does not store bank files.

## Image

A `v*` tag publishes `ghcr.io/nidavellirmetal/moneta-web`. Pin the digest: the notes of [each release](https://github.com/NidavellirMetal/moneta-web/releases) list it. `DIGEST` below is that `sha256:` value. The process listens on port 8080 and serves the built client. API calls stay on the same origin, so the proxy sends `/api/` to the engine.

```bash
docker run --rm --read-only --cap-drop ALL --security-opt no-new-privileges \
  --tmpfs /tmp \
  -p 127.0.0.1:8080:8080 \
  "ghcr.io/nidavellirmetal/moneta-web@${DIGEST}"
```

The page does not register a line. Confirmation stays on the engine.

### Interface of the image

This holds from `v0.2.0` on. `v0.1.0` has `/usr/bin/wget` in place of the probe, and runs as the user name `nginx`.

| Item | Value |
| --- | --- |
| Port | `8080`, plain HTTP |
| User | `101:102` |
| Writable path | `/tmp` only. The root can be read-only, and no capability is needed |
| Health probe | `/usr/bin/moneta-healthcheck`, no argument. It exits `0` only when `http://127.0.0.1:8080/` answers `200` within 2 s |

The image has no shell, `wget`, or `curl`. A deployment that declares its own health check has to use the probe:

```yaml
healthcheck:
  test: ["CMD", "/usr/bin/moneta-healthcheck"]
```

A `command:` override replaces only `-g "daemon off;"`.

### Headers, caching, and logs

- Files under `/assets/` carry a content hash and are cached for one year as `immutable`. Every other path serves the entry page with `Cache-Control: no-cache`. A missing asset answers `404`.
- Every answer, errors included, carries `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, and `Cross-Origin-Opener-Policy`.
- **HSTS is not sent.** The container speaks plain HTTP, and a setup without TLS is supported. The proxy that ends TLS sends `Strict-Transport-Security`.
- The access log holds the path without the query string, and no `Referer`, because the search text of the ledger is in the query. The error log starts at `crit`, because a lower nginx message quotes the request line. The proxy in front keeps its own log, so it has to drop the query too.

## Check

```bash
sh scripts/check-ci-local.sh
```

It needs Docker, `gh` with a login, `uv`, and `actionlint`. It runs the checks of the workflows with the scripts of the commits that they pin, and it names each job that only GitHub or a schedule can run. Node runs in the `node:26-bookworm` image.

`sh scripts/e2e.sh` runs only the browser suite: the web image of this tree, the engine release that the contract names, and a synthetic household, in Playwright. It opens every page on a wide and on a 320 pixel screen, in light and dark, and in both languages, and checks each one with axe. Arguments after `local` go to Playwright, such as `sh scripts/e2e.sh local --project journeys`. `E2E_KEEP=1` leaves the stack up.

To move the engine contract to a newer release, run `contract_lock.py --lock vendor/moneta/contract.lock.json update <tag>` from the [pinned commondevops scripts](https://github.com/pirlruc/commondevops/blob/v6.33.0/scripts/contract_lock.py), then `npm run generate:api`.

## License

Proprietary — All Rights Reserved. See [`LICENSE`](LICENSE). Releases up to `v0.2.1` stay under the MIT License.
