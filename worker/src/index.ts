import { Anthropic, textFromEvents, type Repo } from "./anthropic";
import {
  SESSION_COOKIE, clearCookie, createSession, destroySession, hashPassword,
  passwordProblems, publicUser, readCookie, sessionCookie, userForToken, verifyPassword,
  type SessionContext, type SessionUser,
} from "./auth";
import { handleMcp, rankRecall, reindexPage, requiredScopeFor, sweepDirty } from "./mcp";
import {
  authorize, authorizationServerMetadata, checkBearer, denyPage, insufficientScope, issuerOf,
  protectedResourceMetadata, registerClient, revoke, token as tokenEndpoint, unauthorized,
} from "./oauth";
import { removeCards } from "./semantic";
import { closeWorkspace, moveBoard, moveBoardVectors, renameWorkspace, reopenWorkspace } from "./lifecycle";
import { reapTrash, untrashNode, type TrashEnv } from "./r2trash";
import {
  BOARD_READABLE, IN_BOARD_WORKSPACE, IN_WORKSPACE, NODE_READABLE, boardRole, canAdmin, canWrite, ensurePersonalWorkspace,
  closedWorkspacesFor, nodeRole, workspaceRole, workspacesFor, type Role,
} from "./access";
import { mindboxOrigin, shareUrl } from "./links";
import { fileUrl, frameUrl, serveFile, serveMindbox, type MindboxEnv } from "./mindbox";
import {
  FileError, fileById, filesOf, isFileKind, refreshFileNode, removeFile, storeFile, toMeta,
  wantsSnippet,
} from "./files";
import {
  acceptInvite, canGrant, changeMemberRole, declineInvite, invite, membersOf, pendingFor, removeMember,
  removeWorkspaceMember, revokeInvite, transferOwnership, type Target,
} from "./members";
import {
  createShare, noteView, resolveShare, revokeShare, sharesFor, type ShareEnv,
} from "./shares";
import {
  archiveBoard, archiveNode, emptyTrash, listTrash, purgeTrash, mayRestoreNode, restoreFileRows, restoreTrash, dropNodeEntry,
  sweepTrash,
} from "./trash";
import {
  ARTEFACT_SQL, ArtefactTooLarge, INDEXABLE_SQL, artefactKey, describeArtefact, getArtefact, isArtefact, payloadFromInput, payloadProblem,
  type ArtefactKind,
} from "./artefacts";
import { blocksToMarkdown, parseDoc } from "./markdown";
import { createStarterBoard } from "./starter";
import { deleteAccount, deletionBlockers, exportAccount, exportFilename, finishDeletions, type AccountEnv } from "./account";
import { modeProblem, readMode } from "./mode";
import { legalInfo, securityTxtResponse } from "./legal";

import { capturedMail, mailConfigured, type EmailBinding } from "./mail";
import {
  INVALID_LINK, RATE_LIMITED, UNCONFIGURED, clientIp, consumeToken, isVerified, markVerified, rateBlocked,
  rateHit, resetPassword, revokeAccess, sendResetEmail, sendSignupAttemptEmail, sendVerificationEmail, type Limit,
} from "./emailauth";
import { turnstileSiteKey, verifyTurnstile } from "./turnstile";
import { hashCount, noteHash, probeOn } from "./probe";
import { housekeepingDue, sweepTechnical } from "./housekeeping";
import { TEAM_SPACES_DISABLED, policyFor } from "./policy";
import {
  createOrganisation, createSharedWorkspace, isOrganisationWorkspace, organisationFor, workspaceCreationRefusal,
} from "./organisation";
import { SsoRequiredError, blockedWorkspaces, scopeDb, unscoped } from "./scope";
import { addDomain, removeDomain, verifyDomain } from "./domains";
import { guard, joinOffers, joinOrganisation, securityOf, setEnforce, setPolicy, ssoSummary } from "./org-policy";
import { callbackUrl, completeSso, isEnabled, linkIdentity, removeConfig, resolveIdentity, saveConfig, setEnabled, startLogin, startTest } from "./sso";
import { insertNode, webActor, writeArtefact, writeCard, type CardEdit } from "./versions";
import { landingPage } from "./shell";

export interface Env {
  DB: D1Database;
  IMAGES: R2Bucket;
  /** artefact payloads, keyed `artefacts/<nodeId>` */
  ARTEFACTS: R2Bucket;
  /** either of these authenticates to Anthropic; see README */
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_AUTH_TOKEN?: string;
  ANTHROPIC_AGENT_ID?: string;
  ANTHROPIC_ENVIRONMENT_ID?: string;
  GITHUB_TOKEN?: string; // fine-grained PAT, Contents: Read only
  ALLOWED_ORIGIN?: string;
  /** "true" opens sign-up to anyone; default is owner-first, then invite-only */
  ALLOW_SIGNUPS?: string;
  /**
   * "personal" | "org" | "multitenant"; unset or empty is "multitenant", how
   * every install behaved before this existed. Anything else makes the Worker
   * refuse every request with a 500. See mode.ts and docs/MODES.md.
   */
  MINDMAPS_MODE?: string;
  /** optional: where vulnerability reports go, published in /.well-known/security.txt; see legal.ts */
  SECURITY_CONTACT?: string;
  /** optional: who runs this instance, and how to reach them, shown on /privacy and /terms */
  OPERATOR_NAME?: string;
  OPERATOR_CONTACT?: string;

  /**
   * DNS-over-HTTPS endpoint used to verify domains (Cloudflare's JSON API shape).
   * Default is Cloudflare's; the test suite points it at a mock. See domains.ts.
   */
  DOH_ENDPOINT?: string;
  /** Encrypts organisations' SSO client secrets. Optional: one is generated and kept in D1 when unset. See secrets.ts. */
  SSO_SECRET_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Google's token and tokeninfo endpoints; only the e2e suite points these elsewhere */
  GOOGLE_TOKEN_URL?: string;
  GOOGLE_TOKENINFO_URL?: string;
  /** outbound email: the Email Sending binding and who mail comes from; see mail.ts, docs/EMAIL.md */
  EMAIL?: EmailBinding;
  MAIL_FROM?: string;
  MAIL_FROM_NAME?: string;
  MAIL_DOMAIN?: string;
  /** "capture" keeps mail in R2 for tests; never set it on a real install */
  MAIL_TRANSPORT?: string;
  /**
   * Cloudflare Turnstile on sign-up, forgot-password and resend-verification;
   * on only when the site key (a var) and the secret are both set. See turnstile.ts.
   */
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  /** Siteverify's address; only the e2e suite points this elsewhere */
  TURNSTILE_VERIFY_URL?: string;
  /** "1" lets the e2e suite see where passwords are hashed (probe.ts); never set it on a real install */
  HASH_PROBE?: string;
  /** where the browser lands after Google sends us back */
  APP_ORIGIN?: string;
  /** stable public origin; see issuerOf in oauth.ts */
  PUBLIC_ORIGIN?: string;
  /**
   * The mindbox: where HTML artefacts run, and the key their URLs are signed
   * with.
   *
   * Both absent means the type is unavailable rather than insecure: the frame
   * endpoint 503s and the mindbox refuses to serve. That is the correct failure —
   * serving author-written script from the app's own origin would hand it the
   * session cookie. See mindbox.ts.
   */
  MINDBOX_ORIGIN?: string;
  MINDBOX_SECRET?: string;
  /** the built web app; see shell.ts */
  ASSETS?: Fetcher;
  /** semantic recall; absent locally, where recall falls back to keywords */
  AI?: Ai;
  VECTORS?: VectorizeIndex;
}

const id = () => crypto.randomUUID();
const now = () => Date.now();

/**
 * The markdown projection of a document, derived here rather than trusted.
 *
 * `body` is what FTS indexes and what the embeddings are built from, so it has
 * to be the whole document as markdown. The browser editor used to send its own
 * `body` — a plain-text join with `·` separators, clipped to 500 characters —
 * which meant a card edited in the app was searchable and recallable only on
 * its opening paragraph. Four cards in production were sitting at exactly 500
 * characters when this was found.
 *
 * Deriving it server-side from `doc` means there is one implementation and no
 * client can get it wrong. A `body` sent by a caller alongside a `doc` is
 * ignored.
 */
const bodyFromDoc = (doc: unknown): string =>
  typeof doc === "string" ? blocksToMarkdown(parseDoc(doc)) : "";

/**
 * Whether a newly written node needs embedding, as an `index_dirty` value.
 *
 * Only cards and notes are retrievable, and a node with neither title nor prose
 * has nothing to embed — marking it would queue a sweep that finds nothing to
 * do. Returns null (clean) in both cases.
 */
const markIndex = (type: string, title: string, body: string): number | null =>
  (type === "card" || type === "note") && (title?.trim() || body?.trim()) ? now() : null;

/**
 * Nodes plus the one fact that isn't on the row: whether the card has a
 * research thread. Checklist progress is derived from the doc on the client.
 */
const NODES_WITH_STATE = `
  SELECT n.*,
    (SELECT s.status FROM sessions s
      WHERE s.node_id = n.id
      ORDER BY s.created_at DESC LIMIT 1)            AS thread
  FROM nodes n
  WHERE n.board_id = ?
`;

const cors = (env: Env) => ({
  "access-control-allow-origin": env.ALLOWED_ORIGIN ?? "*",
  "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
  // Authorization and the MCP transport headers are needed by any MCP client
  // running in a browser; the app itself only needs content-type.
  "access-control-allow-headers":
    "content-type, authorization, mcp-protocol-version, mcp-method, mcp-name, mcp-session-id",
  // the session cookie must survive a cross-origin call in dev
  "access-control-allow-credentials": "true",
});

const json = (env: Env, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...cors(env) },
  });

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { headers: cors(env) });

    // An invalid MINDMAPS_MODE stops everything, loudly, instead of guessing.
    const badMode = modeProblem(env);
    if (badMode) {
      console.error(badMode);
      return json(env, { error: badMode, code: "invalid_mode" }, 500);
    }

    const url = new URL(req.url);
    const seg = url.pathname.split("/").filter(Boolean); // ["api", ...]

    try {
      // The landing page, with this instance's address in its image tags.
      if (url.pathname === "/") {
        const page = await landingPage(req, env);
        if (page) return page;
      }

      // HTML artefacts, served from the mindbox. Dispatched first and
      // deliberately without a session: this path authenticates with a signed,
      // expiring URL because the origin it answers on must never hold a cookie.
      // See mindbox.ts for why.
      const framed = await serveMindbox(req, env as unknown as MindboxEnv, url);
      if (framed) return framed;

      // Uploaded files leave by the same door and for the same reason: some of
      // them are documents that can run script, and script must never run on
      // the origin holding the session cookie.
      const download = await serveFile(req, env as unknown as MindboxEnv, url);
      if (download) return download;

      // The MCP surface sits at the root, outside /api, and authenticates with
      // an OAuth bearer token rather than the browser session cookie. It has to
      // be dispatched before the cookie gate below, which would 401 it.
      const mcp = await mcpSurface(req, env, url, seg);
      if (mcp) return mcp;

      /*
       * Shared artefacts, read without a session.
       *
       * Dispatched above the cookie gate on purpose: a share link has to work
       * for someone who has no account, so it must not be reachable only by
       * being signed in. Authorisation is the token itself, and the resolver
       * returns one artefact and nothing around it.
       */
      if (seg[0] === "api" && seg[1] === "shared" && seg[2] && req.method === "GET") {
        const token = seg[2];
        const found = await resolveShare(env as unknown as ShareEnv, token, {
          withPayload: true,
        });
        if (!found) return json(env, { error: "This link is not available." }, 404);
        ctx.waitUntil(noteView(env as unknown as ShareEnv, token));
        return json(env, {
          kind: found.kind,
          title: found.title,
          payload: found.payload,
          // The mindbox renders pages; the viewer only needs somewhere to point.
          frame:
            found.kind === "html"
              ? `${mindboxOrigin(env, req)}/s/${found.nodeId}?t=${encodeURIComponent(token)}`
              : null,
        });
      }

      // What the privacy policy and terms pages need to know: the mode and who
      // runs this instance. Public, because those pages are readable signed out.
      if (seg[0] === "api" && seg[1] === "legal" && seg.length === 2 && req.method === "GET")
        return json(env, legalInfo(env));

      const user = await userForToken(env.DB, readCookie(req, SESSION_COOKIE));

      // From here on, everything this request reads goes through a handle that
      // knows which organisations this session is locked out of (enforce-SSO).
      // Nearly always none, and then it is the plain handle. See scope.ts.
      if (user) env = { ...env, DB: scopeDb(env.DB, user.id, await blockedWorkspaces(env.DB, user.email, user.sso_workspace_id)) };

      // auth endpoints are the only ones reachable signed-out
      if (seg[1] === "auth") return await authRoute(req, env, seg, user, ctx);

      // The e2e suite's window onto captured mail. 404 unless MAIL_TRANSPORT is "capture".
      if (seg[0] === "api" && seg[1] === "_mail" && req.method === "GET") {
        const sent = await capturedMail(env, url.searchParams.get("to") ?? "");
        return sent ? json(env, sent) : json(env, { error: "not found" }, 404);
      }

      if (seg[0] === "api" && seg[1] === "_probe" && seg[2] === "hash" && req.method === "GET") {
        return probeOn(env)
          ? json(env, { count: hashCount(url.searchParams.get("who") ?? "") })
          : json(env, { error: "not found" }, 404);
      }

      if (!user) return json(env, { error: "not signed in" }, 401);
      return await route(req, env, seg, user, ctx);
    } catch (err: any) {
      // Locked out by the organisation's enforce-SSO: not a failure, an instruction.
      if (err instanceof SsoRequiredError)
        return json(env, { error: err.message, code: err.code, workspace_id: err.workspaceId }, 403);
      console.error(err);
      return json(env, { error: String(err?.message ?? err) }, 500);
    }
  },

  /**
   * Re-embed cards edited in the browser.
   *
   * The write marks the row; this does the inference a moment later, so a burst
   * of debounced PATCHes from one typing session becomes a single embedding of
   * the final text rather than one per pause. See 0018.
   *
   * Bounded per tick: a sweep is a burst of Workers AI calls and the point is
   * to keep it small and frequent. Anything left over is picked up next minute,
   * oldest first, so nothing starves.
   */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const badMode = modeProblem(env);
    if (badMode) return console.error(`scheduled work skipped: ${badMode}`);
    ctx.waitUntil(
      sweepDirty(env as Parameters<typeof sweepDirty>[0]).then(
        (n) => {
          if (n) console.log(`reindexed ${n} edited card${n === 1 ? "" : "s"}`);
        },
        (err) => console.error("dirty sweep failed", err),
      ),
    );
    // Deleted R2 objects, once past the retention window and still referenced by
    // nothing. Independent of the reindex above: neither should be able to stop
    // the other from running.
    ctx.waitUntil(
      reapTrash(env as unknown as TrashEnv).then(
        (n) => {
          if (n) console.log(`reaped ${n} expired object${n === 1 ? "" : "s"}`);
        },
        (err) => console.error("trash reap failed", err),
      ),
    );
    // A deletion that stopped between closing the account and deleting what it
    // owned. Normally finds nothing: one indexed read.
    ctx.waitUntil(
      finishDeletions(env as unknown as AccountEnv).then(
        (n) => {
          if (n) console.log(`finished ${n} interrupted account deletion${n === 1 ? "" : "s"}`);
        },
        (err) => console.error("account deletion sweep failed", err),
      ),
    );
    // The rate-limit and email-token tables: expired rows are marked, and old
    // rate-limit counters removed (housekeeping.ts). Due every few minutes, not every one.
    if (housekeepingDue(_event.scheduledTime))
      ctx.waitUntil(
        sweepTechnical(env.DB).then(
          (n) => {
            if (n.rateExpired || n.rateRemoved || n.tokensExpired)
              console.log(
                `housekeeping: expired ${n.rateExpired} rate limit${n.rateExpired === 1 ? "" : "s"}, ` +
                  `removed ${n.rateRemoved}, expired ${n.tokensExpired} email token${n.tokensExpired === 1 ? "" : "s"}`,
              );
          },
          (err) => console.error("housekeeping failed", err),
        ),
      );
    // The archived rows themselves. Kept separate from the object reap above so
    // a failure in either cannot strand the other: the row sweep is a plain
    // delete, the object reap talks to R2 and can fail transiently.
    ctx.waitUntil(
      sweepTrash(env as unknown as TrashEnv).then(
        (n) => {
          if (n) console.log(`purged ${n} expired trash entr${n === 1 ? "y" : "ies"}`);
        },
        (err) => console.error("trash sweep failed", err),
      ),
    );
  },
};

/**
 * The MCP server and the OAuth endpoints that protect it.
 *
 * Returns null when the path isn't ours, so the normal app routing continues.
 * Everything here lives at the root rather than under /api because the OAuth
 * discovery paths are fixed by RFC 9728 / RFC 8414 and the MCP endpoint URL is
 * what a user pastes into `claude mcp add`.
 */
async function mcpSurface(
  req: Request,
  env: Env,
  url: URL,
  seg: string[],
): Promise<Response | null> {
  const m = req.method;

  // --- discovery -----------------------------------------------------------
  // RFC 9728 defines both a path-suffixed form (for a resource with a path) and
  // the bare one. Clients differ on which they try, so serve both.
  if (seg[0] === ".well-known") {
    const doc = seg[1];
    if (doc === "security.txt" && seg.length === 2 && (m === "GET" || m === "HEAD"))
      return securityTxtResponse(req, env);
    if (doc === "oauth-protected-resource") return protectedResourceMetadata(req, env);
    if (doc === "oauth-authorization-server" || doc === "openid-configuration")
      return authorizationServerMetadata(req, env);
    return null;
  }

  // --- authorization server ------------------------------------------------
  // All under /oauth. `/register` was tempting and wrong: it is also the app's
  // sign-up route, and serving both from one origin made the Worker shadow the
  // page.
  if (seg[0] === "oauth") {
    if (seg[1] === "register" && m === "POST") return await registerClient(req, env.DB);
    if (seg[1] === "authorize" && (m === "GET" || m === "POST")) return await authorize(req, env);
    if (seg[1] === "token" && m === "POST") return await tokenEndpoint(req, env);
    if (seg[1] === "revoke" && m === "POST") return await revoke(req, env);
    if (seg[1] === "deny") return denyPage();
    return null;
  }

  // --- the MCP endpoint ----------------------------------------------------
  if (seg[0] !== "mcp" || seg.length !== 1) return null;

  // Origin check guards against DNS rebinding: a page in someone's browser
  // must not be able to drive a local MCP server. Requests from a real harness
  // carry no Origin at all, which is why absence is allowed.
  const origin = req.headers.get("origin");
  if (origin && origin !== issuerOf(req, env) && origin !== env.ALLOWED_ORIGIN && origin !== env.APP_ORIGIN)
    return new Response(JSON.stringify({ jsonrpc: "2.0", error: { code: -32600, message: "bad origin" } }), {
      status: 403,
      headers: { "content-type": "application/json" },
    });

  // This revision has no GET stream and no sessions to delete.
  if (m === "GET" || m === "DELETE")
    return new Response(null, { status: 405, headers: { allow: "POST, OPTIONS" } });
  if (m !== "POST") return new Response(null, { status: 405, headers: { allow: "POST, OPTIONS" } });

  // Peek at the method to decide which scope this request needs, so the 401
  // challenge asks for the minimum rather than everything.
  const raw = await req.text();
  let peeked: any = null;
  try {
    peeked = JSON.parse(raw);
  } catch {
    /* handleMcp reports the parse error properly */
  }
  const wanted =
    peeked?.method === "tools/call" && peeked?.params?.name
      ? requiredScopeFor(String(peeked.params.name))
      : "mindmaps:read";

  const check = await checkBearer(req, env.DB, env);
  if (!check.ok) {
    const why = {
      missing: undefined,
      invalid: "token not recognised",
      expired: "token expired",
      audience: "token was not issued for this server",
    }[check.reason];
    return unauthorized(req, env, `mindmaps:read mindmaps:write`, why);
  }
  if (!check.grant.scopes.includes(wanted)) return insufficientScope(req, env, wanted);

  // hand the already-read body onward, on a handle that knows which organisations
  // this connection is locked out of (scope.ts)
  return await handleMcp(
    new Request(req, { body: raw }),
    { ...env, PUBLIC_ORIGIN: issuerOf(req, env), DB: scopeDb(env.DB, check.grant.userId, check.grant.blocked) } as typeof env,
    check.grant,
  );
}

async function route(
  req: Request,
  env: Env,
  seg: string[],
  user: SessionContext,
  ctx: ExecutionContext,
): Promise<Response> {
  const [, a, b, c, d] = seg; // seg[0] === "api"
  const m = req.method;

  // --- the account itself --------------------------------------------------

  /*
   * Everything this user owns, as one zip. A GET with a session cookie and no
   * side effects, so a plain link (`<a href download>`) is all the app needs.
   * `no-store`: the body is the user's whole account and must not sit in a
   * shared cache or the browser's.
   */
  if (a === "account" && b === "export" && m === "GET") {
    const { body, done } = exportAccount(env as unknown as AccountEnv, user);
    ctx.waitUntil(done);
    return new Response(body, {
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="${exportFilename()}"`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        ...cors(env),
      },
    });
  }

  /*
   * Delete the account. The body carries the confirmation, `{ email }` or
   * `{ password }`; the cookie alone is not enough to erase an account, or a
   * session left open on a shared machine could do it in one request.
   */
  // What would stop this account being deleted right now, for the settings
  // dialog to say so before anyone types a confirmation.
  if (a === "account" && b === "delete-blockers" && !c && m === "GET") {
    return json(env, { workspaces: await deletionBlockers(env.DB, user.id) });
  }

  if (a === "account" && !b && m === "DELETE") {
    const body = await req.json<any>().catch(() => ({}));
    const outcome = await deleteAccount(env as unknown as AccountEnv, user.id, body ?? {});
    if (!outcome.ok)
      return json(env, { error: outcome.error, ...(outcome.workspaces ? { workspaces: outcome.workspaces } : {}) }, outcome.status);
    return new Response(JSON.stringify({ ok: true }), {
      headers: { "content-type": "application/json", "set-cookie": clearCookie(req), ...cors(env) },
    });
  }

  // --- an organisation's domains, policy and SSO ------------------------------

  if (a === "workspaces" && b && (c === "security" || c === "domains" || c === "policy" || c === "sso" || c === "join")) {
    const res = await orgSettingsRoute(req, env, seg, user);
    if (res) return res;
  }

  if (a === "join-offers" && !b && m === "GET") {
    const offers = await joinOffers(env, user);
    return "ok" in offers ? json(env, { error: offers.error, code: offers.code }, offers.status) : json(env, offers);
  }

  // --- boards --------------------------------------------------------------

  if (a === "boards" && !b && m === "GET") {
    // Pinned first, then manual order; recency only breaks ties among rows that
    // never got a position. Dragging is an explicit statement about where
    // something belongs, so it must not be undone by touching a card, and
    // pinning is a second such statement that outranks it.
    // Personal mode lists the personal home and what was shared with you, and
    // leaves the team spaces out (policy.ts); everywhere else, everything readable.
    const homeOnly = !policyFor(env).teamSpaces;
    const { results } = await env.DB.prepare(
      // `shared_with` counts people given this one mindmap directly. Workspace
      // members are deliberately not counted: everything in a workspace is
      // visible to everyone in it, so a badge on every board would say nothing.
      // The signal worth showing is "this one has been handed to someone".
      `SELECT b.*,
              (SELECT COUNT(*) FROM board_shares bs WHERE bs.board_id = b.id) AS shared_with
         FROM boards b
        WHERE b.parent_id IS NULL AND ${BOARD_READABLE("b")}${homeOnly ? ` AND ${IN_BOARD_WORKSPACE("b", 2, 1)}` : ""}
        ORDER BY b.pinned DESC, b.position IS NULL, b.position ASC, b.updated_at DESC`,
    )
      .bind(...(homeOnly ? [user.id, user.id] : [user.id]))
      .all();
    return json(env, results.map(hydrateBoard));
  }

  /**
   * Recall, for a person.
   *
   * The same `rankRecall` the MCP tool runs, returned as data instead of
   * markdown. One pipeline, two presentations: a second ranking for the UI
   * would drift from the agent's within a week, and then "you and your agent
   * see the same thing" stops being true.
   */
  if (a === "recall" && !b && m === "GET") {
    const url = new URL(req.url);
    const q = (url.searchParams.get("q") ?? "").trim();
    if (!q) return json(env, { hits: [], found: 0 });
    const scope = url.searchParams.get("mindmap_id");
    // The workspace the user is looking at, so recall stays one vector query
    // and never mixes work with personal context. Absent means "everywhere",
    // which is what an agent gets.
    // Personal mode has one place to be: the personal home (whose id is the
    // user's), plus what was shared in. A workspace named here is ignored.
    const ws = policyFor(env).teamSpaces ? url.searchParams.get("workspace") : user.id;
    const result = await rankRecall(env, user.id, q, scope || null, 1, ws || null);
    return json(env, result);
  }

  /**
   * Rebuild `body` as markdown from `doc`, a page at a time.
   *
   * One-off repair for documents written before the derivation above existed.
   * Anything the browser editor saved has a `body` that is plain text clipped
   * to 500 characters, so those cards are missing from search and from recall
   * below their opening paragraph.
   *
   * Marks every card it rewrites as dirty, because the embeddings were built
   * from the truncated text and are wrong in exactly the same way. The sweep
   * picks them up.
   */
  if (a === "remarkdown" && !b && m === "POST") {
    const body = await req.json<any>().catch(() => ({}));
    const after = body?.after ? String(body.after) : null;
    const limit = Math.max(1, Math.min(200, Number(body?.limit) || 100));

    const { results } = await env.DB.prepare(
      `SELECT n.id, n.doc, n.body
         FROM nodes n JOIN boards b ON b.id = n.board_id
        WHERE ${BOARD_READABLE("b")}
          AND n.type IN (${INDEXABLE_SQL})
          AND n.doc IS NOT NULL AND n.doc != '' AND n.doc != '[]'
          AND (? IS NULL OR n.id > ?)
        ORDER BY n.id
        LIMIT ?`,
    )
      .bind(user.id, after, after, limit)
      .all<{ id: string; doc: string; body: string }>();

    const rows = results ?? [];
    const changed = rows
      .map((r) => ({ id: r.id, body: bodyFromDoc(r.doc), was: r.body ?? "" }))
      .filter((r) => r.body !== r.was);

    if (changed.length)
      await env.DB.batch(
        changed.map((r) =>
          env.DB.prepare(`UPDATE nodes SET body = ?, index_dirty = ? WHERE id = ?`)
            .bind(r.body, now(), r.id),
        ),
      );

    return json(env, {
      scanned: rows.length,
      rewritten: changed.length,
      next: rows.length ? rows[rows.length - 1].id : null,
      done: rows.length < limit,
    });
  }

  /**
   * Re-embed this account's cards, a page at a time.
   *
   * Scoped to the caller: there is no all-users variant, because "re-run
   * inference over everyone's data" is not an action a web request should be
   * able to start. Pump `next` until `done` — see the README.
   */
  if (a === "reindex" && !b && m === "POST") {
    const body = await req.json<any>().catch(() => ({}));
    const after = body?.after ? String(body.after) : null;
    const limit = Math.max(1, Math.min(50, Number(body?.limit) || 25));
    const page = await reindexPage(env, user.id, after, limit);
    return json(env, { ...page, count: page.processed.length });
  }

  if (a === "boards" && !b && m === "POST") {
    const body = await req.json<any>();
    // One above whatever is currently first, so a new mindmap appears at the
    // top without renumbering everything else.
    const top = await env.DB.prepare(
      `SELECT COALESCE(MIN(position), 0) AS top FROM boards
        WHERE user_id = ? AND parent_id IS NULL`,
    )
      .bind(user.id)
      .first<{ top: number }>();
    /*
     * Which workspace this lands in.
     *
     * The caller may name one, but only one they can write to — otherwise
     * creating a mindmap would be a way to write into someone else's space.
     * Anything unnamed or unauthorised falls back to the personal workspace,
     * which every account has and whose id is the user's own.
     */
    let workspaceId = await ensurePersonalWorkspace(env.DB, user.id);
    if (body.workspace_id && body.workspace_id !== workspaceId) {
      if (!policyFor(env).teamSpaces) return json(env, TEAM_SPACES_DISABLED, 403);
      const role = await workspaceRole(env.DB, user.id, String(body.workspace_id));
      if (!canWrite(role))
        return json(env, { error: "You cannot add mindmaps to that workspace." }, 403);
      workspaceId = String(body.workspace_id);
    }

    const board = {
      id: id(),
      name: body.name ?? "Untitled mindmap",
      status: body.status ?? "active",
      parent_id: body.parent_id ?? null,
      node_id: body.node_id ?? null,
      created_at: now(),
      updated_at: now(),
      user_id: user.id,
      position: (top?.top ?? 0) - 1,
      description: body.description ?? null,
      labels: normaliseLabels(body.labels),
      pinned: body.pinned ? 1 : 0,
      workspace_id: workspaceId,
    };
    await env.DB.prepare(
      `INSERT INTO boards (id,name,status,parent_id,node_id,created_at,updated_at,user_id,position,description,labels,pinned,workspace_id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    )
      .bind(...Object.values(board))
      .run();
    return json(env, hydrateBoard(board), 201);
  }

  /**
   * Rewrite the rail order.
   *
   * Takes the full ordered list rather than a moved-item delta: the client
   * already knows the order it just rendered, and sending it whole means a
   * dropped request can never leave the list half-renumbered. Ids the caller
   * doesn't own are ignored rather than rejected, so a stale tab can't
   * renumber someone else's boards.
   */
  /*
   * Rail order.
   *
   * `position` and `pinned` are columns on the board, which was right when a
   * board had exactly one reader. Shared, they are a shared preference: two
   * people dragging the same mindmap fight over one column, and pinning it
   * pins it for everyone.
   *
   * Left shared for now rather than quietly making a member's drag do nothing.
   * The real fix is a `board_prefs(user_id, board_id, position, pinned)` table
   * so ordering is per person, which is a migration and a merge rule, not a
   * filter change — noted in TODO.md.
   */
  if (a === "boards" && b === "reorder" && m === "POST") {
    const { ids } = await req.json<{ ids?: unknown }>();
    if (!Array.isArray(ids)) return json(env, { error: "ids must be an array" }, 400);

    const { results } = await env.DB.prepare(
      `SELECT b.id FROM boards b
        WHERE b.parent_id IS NULL AND ${BOARD_READABLE("b")}`,
    )
      .bind(user.id)
      .all<{ id: string }>();
    const mine = new Set((results ?? []).map((r) => r.id));

    const ordered = ids.filter((v): v is string => typeof v === "string" && mine.has(v));
    if (!ordered.length) return json(env, { ok: true });

    await env.DB.batch(
      ordered.map((id, i) =>
        // Rail order is a shared column, not a per-user preference — see the
        // note above this route. Restricted to boards you can write so a viewer
        // cannot rearrange someone else's sidebar.
        env.DB.prepare(
          `UPDATE boards SET position = ?1
            WHERE id = ?2 AND ${BOARD_READABLE("boards", 3)}`,
        )
          .bind(i, id, user.id),
      ),
    );
    return json(env, { ok: true, count: ordered.length });
  }

  if (a === "boards" && b && !c && m === "PATCH") {
    const p = await req.json<any>();
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const k of ["name", "status", "home_view", "description"]) {
      if (p[k] !== undefined) {
        sets.push(`${k} = ?`);
        vals.push(p[k]);
      }
    }
    if (p.labels !== undefined) {
      sets.push("labels = ?");
      vals.push(normaliseLabels(p.labels));
    }
    if (p.pinned !== undefined) {
      sets.push("pinned = ?");
      vals.push(p.pinned ? 1 : 0);
    }
    if (!sets.length) return json(env, { ok: true });
    sets.push("updated_at = ?");
    vals.push(now(), b);
    {
      const deny = await requireBoardAdmin(env, user, b);
      if (deny) return deny;
    }
    await env.DB.prepare(`UPDATE boards SET ${sets.join(",")} WHERE id = ?`)
      .bind(...vals)
      .run();
    const updated = await env.DB.prepare(`SELECT * FROM boards WHERE id = ?`)
      .bind(b)
      .first();
    return json(env, hydrateBoard(updated));
  }

  // ON DELETE CASCADE clears this board's nodes, edges, strokes and any
  // sub-boards their cards owned — which is exactly why it is archived first.
  // This was the most destructive action in the app: it took every sheet on the
  // mindmap with it and left their R2 objects orphaned, with no way back.
  if (a === "boards" && b && !c && m === "DELETE") {
    {
      const deny = await requireBoardAdmin(env, user, b);
      if (deny) return deny;
    }
    await archiveBoard(env, user.id, b);

    // Vectors live in Vectorize and know nothing about this delete. Left
    // behind, they keep returning cards that no longer exist.
    const doomed = await env.DB.prepare(`SELECT id FROM nodes WHERE board_id = ?`)
      .bind(b)
      .all<{ id: string }>();
    await env.DB.prepare(`DELETE FROM boards WHERE id = ?`).bind(b).run();
    const ids = (doomed.results ?? []).map((r) => r.id);
    if (ids.length) await removeCards(env, ids);
    return json(env, { ok: true });
  }

  // --- trash ---------------------------------------------------------------

  // --- workspaces and members ---------------------------------------------

  if (a === "workspaces" && !b && m === "GET") {
    await ensurePersonalWorkspace(env.DB, user.id);
    return json(env, await workspacesFor(env.DB, user.id, policyFor(env).teamSpaces));
  }

  if (a === "workspaces" && !b && m === "POST") {
    if (!policyFor(env).teamSpaces) return json(env, TEAM_SPACES_DISABLED, 403);
    // What mode this instance is in decides whether a shared workspace may be
    // made this way at all (organisation.ts).
    const no = await workspaceCreationRefusal(env);
    if (no) return json(env, { error: no.error, code: no.code }, no.status);
    const body = await req.json<any>().catch(() => ({}));
    const name = String(body?.name ?? "").trim() || "New workspace";
    const wsId = await createSharedWorkspace(env.DB, user.id, name);
    return json(env, { id: wsId, name, owner_id: user.id, personal: 0, role: "owner" }, 201);
  }

  // The organisation: what this person sees of it, and making it.
  if (a === "organisation" && !b && m === "GET") {
    return json(env, await organisationFor(env, user));
  }

  if (a === "organisation" && !b && m === "POST") {
    const body = await req.json<any>().catch(() => ({}));
    const res = await createOrganisation(env, user.id, body ?? {});
    if (!res.ok) return json(env, { error: res.error, code: res.code }, res.status);
    return json(env, { id: res.id, name: res.name, owner_id: user.id, personal: 0, role: "owner", adopted: res.adopted }, 201);
  }

  // The owner's closed workspaces, for reopening. Before the `:id` routes below
  // so "closed" is not read as an id.
  if (a === "workspaces" && b === "closed" && !c && m === "GET") {
    return json(env, policyFor(env).teamSpaces ? await closedWorkspacesFor(env.DB, user.id) : []);
  }

  // Owners and admins rename; only the owner closes and reopens. Rules and the
  // reasons for them are in lifecycle.ts.
  if (a === "workspaces" && b && !c && m === "PATCH") {
    const body = await req.json<any>().catch(() => ({}));
    const res = await renameWorkspace(env, user.id, b, body?.name);
    return res.ok ? json(env, { id: res.id, name: res.name, updated_at: res.updated_at }) : json(env, { error: res.error }, res.status);
  }

  if (a === "workspaces" && b && c === "close" && !d && m === "POST") {
    // Closing the organisation would leave an org-mode instance with none, and
    // creating another is refused: there would be no way back but the database.
    if (await isOrganisationWorkspace(env, b))
      return json(env, { error: "This is the organisation of this instance and cannot be closed.", code: "organisation_cannot_close" }, 409);
    const res = await closeWorkspace(env, user.id, b);
    return res.ok ? json(env, { ok: true, closed_at: res.closed_at, reopen_until: res.reopen_until }) : json(env, { error: res.error }, res.status);
  }

  if (a === "workspaces" && b && c === "reopen" && !d && m === "POST") {
    const res = await reopenWorkspace(env, user.id, b);
    return res.ok ? json(env, { ok: true }) : json(env, { error: res.error }, res.status);
  }

  // Move a mindmap, with its sub-mindmaps, to another workspace. Vectors follow
  // after the response; see moveBoardVectors.
  if (a === "boards" && b && c === "move" && !d && m === "POST") {
    const body = await req.json<any>().catch(() => ({}));
    // Nothing new goes into a team space while they are hidden (personal mode).
    if (!policyFor(env).teamSpaces && typeof body?.workspace_id === "string") {
      const to = await env.DB.prepare(`SELECT personal FROM workspaces WHERE id = ?`).bind(body.workspace_id).first<{ personal: number }>();
      if (to && !to.personal) return json(env, TEAM_SPACES_DISABLED, 403);
    }
    const res = await moveBoard(env, user.id, b, body?.workspace_id);
    if (!res.ok) return json(env, { error: res.error }, res.status);
    ctx.waitUntil(moveBoardVectors(env as Parameters<typeof moveBoardVectors>[0], res.id, res.workspace_id));
    return json(env, { ok: true, id: res.id, workspace_id: res.workspace_id });
  }

  /*
   * Members of a workspace, mindmap or artefact.
   *
   * One route shape for all three because the question is identical — who can
   * see this — and only the table differs. `canGrant` is what encodes that
   * workspaces and mindmaps are owner-only while an artefact can be passed on
   * by anyone who may edit it.
   */
  if ((a === "workspaces" || a === "boards" || a === "artefacts") && b && c === "members") {
    const target: Target = a === "workspaces" ? "workspace" : a === "boards" ? "board" : "node";

    if (m === "GET") {
      if (!(await canGrant(env, user.id, target, b)))
        return json(env, { error: "not found" }, 404);
      return json(env, await membersOf(env, target, b));
    }

    if (m === "POST") {
      // No new people into a hidden team space. Sharing a mindmap or an artefact
      // is a different route and is never touched by the mode.
      if (target === "workspace" && !policyFor(env).teamSpaces) {
        const space = await env.DB.prepare(`SELECT personal FROM workspaces WHERE id = ?`).bind(b).first<{ personal: number }>();
        if (space && !space.personal) return json(env, TEAM_SPACES_DISABLED, 403);
      }
      if (!(await canGrant(env, user.id, target, b)))
        return json(env, { error: "You cannot share that." }, 403);
      const body = await req.json<any>().catch(() => ({}));
      // Admins are appointed from existing members (PATCH), never invited: an
      // invite for someone with no account yet cannot carry the role.
      if (target === "workspace" && body?.role === "admin")
        return json(env, { error: "Invite as editor or viewer, then make them an admin." }, 400);
      const role = body?.role === "viewer" ? "viewer" : "editor";
      const result = await invite(env, user.id, target, b, String(body?.email ?? ""), role);
      if (!result) return json(env, { error: "That does not look like an email address." }, 400);
      if (result.denied) return json(env, { error: result.denied.error, ...(result.denied.code ? { code: result.denied.code } : {}) }, result.denied.status);
      return json(env, result, 201);
    }
  }

  if ((a === "workspaces" || a === "boards" || a === "artefacts") && b && c === "members" && d && m === "DELETE") {
    const target: Target = a === "workspaces" ? "workspace" : a === "boards" ? "board" : "node";
    if (target === "workspace") {
      const res = await removeWorkspaceMember(env, user.id, b, d);
      return res.ok ? json(env, { ok: true }) : json(env, { error: res.error }, res.status);
    }
    // Leaving is always allowed; removing someone else needs the right to grant.
    if (d !== user.id && !(await canGrant(env, user.id, target, b)))
      return json(env, { error: "You cannot change who has access." }, 403);
    const gone = await removeMember(env, target, b, d);
    return gone ? json(env, { ok: true }) : json(env, { error: "not found" }, 404);
  }

  // Change a member's role. Workspaces only: board shares and artefact grants
  // top out at editor and are changed by inviting again.
  if (a === "workspaces" && b && c === "members" && d && m === "PATCH") {
    const body = await req.json<any>().catch(() => ({}));
    const res = await changeMemberRole(env, user.id, b, d, body?.role);
    return res.ok ? json(env, { ok: true, role: res.role }) : json(env, { error: res.error }, res.status);
  }

  // Move ownership to an existing member; the old owner stays on as an admin.
  if (a === "workspaces" && b && c === "transfer" && !d && m === "POST") {
    const body = await req.json<any>().catch(() => ({}));
    const res = await transferOwnership(env, user.id, b, body?.user_id);
    return res.ok ? json(env, { ok: true, owner_id: res.ownerId }) : json(env, { error: res.error }, res.status);
  }

  // What is waiting for this person to accept or decline, by the address they
  // signed in with. Nothing here joins anyone: see members.ts.
  if (a === "invites" && !b && m === "GET") {
    const pending = await pendingFor(env, user.email);
    // Team spaces are hidden in personal mode (policy.ts): so are invitations to them.
    return json(env, { invites: policyFor(env).teamSpaces ? pending : pending.filter((i) => i.target_type !== "workspace") });
  }

  if (a === "invites" && b && (c === "accept" || c === "decline") && !d && m === "POST") {
    if (c === "accept" && !policyFor(env).teamSpaces) {
      const inv = await env.DB.prepare(`SELECT target_type FROM invites WHERE token = ?`).bind(b).first<{ target_type: string }>();
      if (inv?.target_type === "workspace") return json(env, TEAM_SPACES_DISABLED, 403);
    }
    const res =
      c === "accept"
        ? await acceptInvite(env, user.id, user.email, b)
        : await declineInvite(env, user.email, b);
    return res.ok
      ? json(env, { ok: true, target_type: res.target_type, target_id: res.target_id, role: res.role })
      : json(env, { error: res.error, ...(res.code ? { code: res.code } : {}) }, res.status);
  }

  if (a === "invites" && b && !c && m === "DELETE") {
    const gone = await revokeInvite(env, user.id, b);
    return gone ? json(env, { ok: true }) : json(env, { error: "not found" }, 404);
  }

  // --- shares -------------------------------------------------------------

  if (a === "artefacts" && b && c === "share" && m === "POST") {
    const body = await req.json<any>().catch(() => ({}));
    const share = await createShare(env as unknown as ShareEnv, user.id, b, {
      expiresAt: typeof body?.expires_at === "number" ? body.expires_at : null,
    });
    if (!share) return json(env, { error: "not found" }, 404);
    return json(env, { ...share, url: shareUrl(env, share.token, req) }, 201);
  }

  if (a === "artefacts" && b && c === "share" && m === "GET") {
    const rows = await sharesFor(env as unknown as ShareEnv, user.id, b);
    return json(
      env,
      rows.map((r) => ({ ...r, url: shareUrl(env, r.token, req) })),
    );
  }

  if (a === "shares" && b && m === "DELETE") {
    const gone = await revokeShare(env as unknown as ShareEnv, user.id, b);
    return gone ? json(env, { ok: true }) : json(env, { error: "not found" }, 404);
  }

  // Every artefact the user owns, newest first.
  //
  // Flat and across all mindmaps on purpose: an artefact is a thing you come
  // back to, and the board it happens to sit on is often the part you have
  // forgotten. `data` carries the counts, so the list describes each one
  // without reading a single R2 object.
  if (a === "artefacts" && !b && m === "GET") {
    const homeOnly = !policyFor(env).teamSpaces;
    const rows = await env.DB.prepare(
      `SELECT n.id, n.type, n.title, n.data, n.updated_at,
              b.id AS board_id, b.name AS board_name
         FROM nodes n
         JOIN boards b ON b.id = n.board_id
        WHERE ${NODE_READABLE("n", "b")}${homeOnly ? ` AND ${IN_WORKSPACE("b", "n", 2, 1)}` : ""} AND n.type IN (${ARTEFACT_SQL})
        ORDER BY n.updated_at DESC
        LIMIT 300`,
    )
      .bind(...(homeOnly ? [user.id, user.id] : [user.id]))
      .all<any>();
    return json(
      env,
      (rows.results ?? []).map((r) => ({ ...r, data: JSON.parse(r.data || "{}") })),
    );
  }

  // A signed URL for rendering an HTML artefact. Ownership is checked here,
  // where there is a session; the mindbox has none and trusts only the
  // signature this produces.
  if (a === "artefacts" && b && c === "frame" && m === "GET") {
    if (!(await canReadNode(env, user, b))) return json(env, { error: "not found" }, 404);
    return json(env, { url: await frameUrl(env as unknown as MindboxEnv, b, mindboxOrigin(env, req)) });
  }

  if (a === "trash" && !b && m === "GET") {
    return json(env, await listTrash(env, user.id));
  }

  if (a === "trash" && b && c === "restore" && m === "POST") {
    const res = await restoreTrash(env, user.id, b);
    if (!res.ok)
      return json(env, { error: res.error ?? "not found" }, res.error === "not found" ? 404 : 409);
    return json(env, { ok: true, board_id: res.boardId });
  }

  if (a === "trash" && b === "empty" && m === "POST") {
    return json(env, { ok: true, removed: await emptyTrash(env, user.id) });
  }

  if (a === "trash" && b && !c && m === "DELETE") {
    const gone = await purgeTrash(env, user.id, b);
    return gone ? json(env, { ok: true }) : json(env, { error: "not found" }, 404);
  }

  /**
   * Just enough of a board to populate a menu: id, title, type.
   *
   * Separate from `contents` because that carries every card's full BlockNote
   * document — on a large board that is hundreds of kilobytes to render a list
   * of titles.
   */
  if (a === "boards" && b && c === "cards" && m === "GET") {
    if (!(await canReadBoard(env, user, b))) return json(env, { error: "no such board" }, 404);
    const { results } = await env.DB.prepare(
      `SELECT id, title, type FROM nodes
        WHERE board_id = ? AND type IN (${INDEXABLE_SQL})
        ORDER BY updated_at DESC`,
    )
      .bind(b)
      .all();
    return json(env, results ?? []);
  }

  // full board contents: nodes + edges + strokes
  if (a === "boards" && b && c === "contents" && m === "GET") {
    if (!(await canReadBoard(env, user, b))) return json(env, { error: "no such board" }, 404);
    const [board, nodes, edges] = await Promise.all([
      env.DB.prepare(`SELECT b.*,
                (SELECT COUNT(*) FROM board_shares bs WHERE bs.board_id = b.id) AS shared_with
           FROM boards b WHERE b.id = ?`).bind(b).first(),
      // child_count and thread make a card's contents legible without opening it
      env.DB.prepare(NODES_WITH_STATE).bind(b).all(),
      // Either endpoint on this board. A link whose far end lives on another
      // mindmap still belongs here — it renders as a stub pointing off-canvas,
      // which is how a mindmap stops being an island.
      env.DB.prepare(
        `SELECT e.id, e.source_id, e.target_id, e.label,
                e.source_handle, e.target_handle,
                sn.board_id AS source_board, tn.board_id AS target_board,
                sn.title    AS source_title, tn.title    AS target_title,
                sb.name     AS source_board_name, tb.name AS target_board_name
           FROM edges e
           JOIN nodes  sn ON sn.id = e.source_id
           JOIN nodes  tn ON tn.id = e.target_id
           JOIN boards sb ON sb.id = sn.board_id
           JOIN boards tb ON tb.id = tn.board_id
          WHERE sn.board_id = ? OR tn.board_id = ?`,
      )
        .bind(b, b)
        .all(),
    ]);
    if (!board) return json(env, { error: "no such board" }, 404);
    return json(env, {
      board: hydrateBoard(board),
      nodes: (nodes.results ?? []).map(hydrateNode),
      edges: edges.results ?? [],
    });
  }

  // --- nodes ---------------------------------------------------------------

  if (a === "nodes" && !b && m === "POST") {
    const p = await req.json<any>();
    {
      const deny = await requireBoardWrite(env, user, p.board_id);
      if (deny) return deny;
    }
    /*
     * An id the caller chose is only ever for a node that is not there.
     *
     * Undo/redo supplies one so a deleted node comes back under its own id, and
     * that node is, by then, gone. Anything else is a collision, and has to be
     * refused before the artefact branch below can touch R2: an id is not a
     * credential, and anyone who has seen one (a viewer, a grantee, a link) must
     * not be able to rewrite what it names by creating "a new node" with it.
     */
    if (p.id !== undefined && (await env.DB.prepare(`SELECT 1 AS hit FROM nodes WHERE id = ?`).bind(p.id).first()))
      return json(env, { error: "A node with that id already exists." }, 409);

    const node = {
      // caller may supply an id so undo/redo can restore the same node and
      // keep any edges that reference it valid
      id: p.id ?? id(),
      board_id: p.board_id,
      type: p.type ?? "note",
      title: p.title ?? "",
      // Derived, never taken from the caller when a document is present.
      body: p.doc ? bodyFromDoc(p.doc) : (p.body ?? ""),
      doc: p.doc ?? null,
      x: p.x ?? 0,
      y: p.y ?? 0,
      w: p.w ?? 260,
      h: p.h ?? 140,
      // An explicit position on a create is a human dropping a card where they
      // chose, so it pins the same way a drag does. Agent-made nodes are
      // inserted by the MCP server and never come through here; undo/redo
      // replays the `data` it captured, so a restored card keeps whatever it
      // had rather than being re-pinned by the replay.
      data: JSON.stringify(
        p.data ?? (p.x !== undefined || p.y !== undefined ? { placed: "hand" } : {}),
      ),
      created_at: now(),
      updated_at: now(),
    };
    // Whether this create may take back something from the trash. Decided once,
    // before anything is read or un-filed: an id is not a credential, so only
    // the one who deleted it, or a writer on the mindmap it left, gets the
    // archived contents. Anyone else is treated as if the id had never existed.
    const mayRestore = await mayRestoreNode(env, user.id, node.id);
    // An artefact's bytes go to R2 and the row keeps a pointer, a summary and
    // the text snapshot the brain reads. They are written *after* the row (see
    // below), so this branch only works out what to write.
    let toWrite: { key: string; json: string } | null = null;
    if (isArtefact(node.type)) {
      // A create that carries a pointer and no payload is a *restore* — undo
      // replays the node it captured, whose `data` is `{r2,kind,...}`. Treating
      // that as "no payload given, make a blank one" is what used to overwrite
      // the real workbook with an empty grid and call it a successful undo.
      const authored = p.sheets ?? p.blocks ?? p.slides ?? p.html;
      const restoring = !p.data?.workbook && !authored && typeof p.data?.r2 === "string";
      const existing = restoring && mayRestore ? await getArtefact(env, node.id) : null;
      if (restoring && !existing)
        return json(
          env,
          { error: "That artefact's contents are gone and cannot be restored." },
          410,
        );

      // Recompute the pointer and snapshot from the bytes rather than trusting
      // the caller's copy, so a restored row can never describe something the
      // object does not say.
      if (existing) await untrashNode(env, node.id);
      const kind = node.type as ArtefactKind;
      const payload =
        existing ??
        p.data?.workbook ??
        payloadFromInput(kind, node.title, {
          sheets: p.sheets,
          blocks: p.blocks,
          slides: p.slides,
          html: p.html,
        });
      // A complete payload handed in as `data.workbook` is held to the same
      // shape check as a PUT, so this route cannot store what the editor
      // cannot open.
      if (!existing && p.data?.workbook) {
        const wrong = payloadProblem(kind, payload);
        if (wrong) return json(env, { error: wrong }, 400);
      }
      const { json: payloadJson, stored } = describeArtefact(node.id, kind, payload);
      // A restore rewrites nothing: the object is already there and is the
      // source of `payload`. A create must not land on an object that already
      // exists (an orphan, or a deleted artefact still in the trash) either.
      if (!restoring) {
        if (await env.ARTEFACTS.head(stored.data.r2))
          return json(env, { error: "A node with that id already exists." }, 409);
        toWrite = { key: stored.data.r2, json: payloadJson };
      }
      node.data = JSON.stringify(stored.data);
      node.body = stored.body;
    } else if (node.type === "image") {
      // Same restore case, one bucket over.
      if (mayRestore) await untrashNode(env, node.id);
    } else if (isFileKind(node.type)) {
      // Undo of a file or folder. The bytes were only filed, so un-filing them
      // here is enough to save them. The rows that say what those bytes *are*
      // cascaded with the node and have to wait until it is back — see below.
      if (mayRestore) await untrashNode(env, node.id);
    }

    try {
      // Row first, bytes second: only the request whose insert succeeded may
      // write the object, so a refused create can never change anyone's payload.
      // If the write itself fails the row goes again rather than pointing at
      // nothing. See insertNode.
      await insertNode(
        env,
        webActor(user.id),
        { ...node, index_dirty: markIndex(node.type, node.title, node.body) },
        { payload: toWrite ?? (isArtefact(node.type) ? "existing" : undefined) },
      );
    } catch (err) {
      // Lost a race for the same id: still a refusal, and R2 was never touched.
      if (isUniqueViolation(err)) return json(env, { error: "A node with that id already exists." }, 409);
      throw err;
    }

    /*
     * A restored file node's rows, put back after the node itself.
     *
     * Strictly after the INSERT, because `files.node_id` is a foreign key: run
     * before it and the whole restore fails with a constraint error, which is
     * exactly what it did the first time this was written. The rows come from
     * the archive rather than from the caller, so an undo cannot invent a file
     * that was never there.
     */
    if (isFileKind(node.type)) {
      const back = await restoreFileRows(env, user.id, node.id);
      if (back) {
        const refreshed = await refreshFileNode(env, node.id, node.type, node.title, webActor(user.id));
        node.data = JSON.stringify(refreshed.data);
        node.body = refreshed.body;
      }
    }

    // The node is live again, so the entry that undo just took back is stale.
    if (mayRestore) await dropNodeEntry(env, node.id);

    return json(env, hydrateNode(node), 201);
  }

  if (a === "nodes" && b && m === "PATCH") {
    {
      const deny = await requireNodeWrite(env, user, b);
      if (deny) return deny;
    }
    const p = await req.json<any>();
    const set: CardEdit["set"] = {};
    for (const k of ["title", "body", "doc", "x", "y", "w", "h", "type"] as const) {
      if (p[k] === undefined) continue;
      // A `doc` always wins: the markdown projection is derived from it here so
      // there is one implementation of that conversion, not one per client.
      if (k === "body" && p.doc !== undefined) continue;
      (set as Record<string, unknown>)[k] = p[k];
    }
    if (p.doc !== undefined) set.body = bodyFromDoc(p.doc);
    /*
     * A position in a PATCH means a human dragged this card, and that pins it.
     *
     * `x`/`y` only ever arrive from a drag — the layout engine writes positions
     * through its own statements, not this route — so the gesture is
     * unambiguous and needs no flag from the client. Every client gets the
     * behaviour for free, including ones we have not written.
     *
     * `data` is set in exactly one clause whichever branch runs, and the merge
     * with `placed` happens in `writeCard`.
     */
    const dragged = p.x !== undefined || p.y !== undefined;
    if (p.data !== undefined) set.data = JSON.stringify(p.data);
    if (!Object.keys(set).length && !dragged) return json(env, { ok: true });

    // Mark for re-embedding only when the *prose* changed. A drag sends x/y on
    // every drop, and a resize sends w/h; marking on those would queue an
    // inference call for moving a card across the canvas. `title`, `body` and
    // `doc` are the only fields the index is derived from.
    const prose = ["title", "body", "doc"].some((k) => p[k] !== undefined);
    await writeCard(env, webActor(user.id), {
      nodeId: b,
      set,
      placed: dragged,
      reindex: prose ? now() : undefined,
    });
    return json(env, { ok: true });
  }

  // One node, for a route that opens a single artefact and needs its title
  // without fetching the board it sits on.
  if (a === "nodes" && b && !c && m === "GET") {
    if (!(await canReadNode(env, user, b))) return json(env, { error: "not found" }, 404);
    const row = await env.DB.prepare(`SELECT * FROM nodes WHERE id = ?`).bind(b).first();
    return row ? json(env, hydrateNode(row)) : json(env, { error: "not found" }, 404);
  }

  /**
   * The artefact payload, for the editor route.
   *
   * Deliberately not part of `/boards/:id/contents`. That query is
   * `SELECT n.*`, so a board holding several sheets would ship all of them on
   * open. The board gets a pointer and a summary; only the editor fetches
   * bytes, and only for the one node it is showing.
   */
  if (a === "artefacts" && b && !c && m === "GET") {
    if (!(await canReadNode(env, user, b))) return json(env, { error: "not found" }, 404);
    const payload = await getArtefact(env, b);
    if (!payload) return json(env, { error: "no payload" }, 404);
    return json(env, payload);
  }

  if (a === "artefacts" && b && !c && m === "PUT") {
    {
      const deny = await requireNodeWrite(env, user, b);
      if (deny) return deny;
    }
    const row = await env.DB.prepare(`SELECT type, board_id FROM nodes WHERE id = ?`)
      .bind(b)
      .first<{ type: string; board_id: string }>();
    if (!row || !isArtefact(row.type)) return json(env, { error: "not an artefact" }, 400);

    // 400 for a body that is not an artefact of this kind, 413 for one that is
    // too big. A bad write used to be accepted (`null` replaced the payload and
    // the editor could not open it again) or refused as "too large" whatever
    // was wrong with it.
    let payload: unknown;
    try {
      payload = await req.json<unknown>();
    } catch {
      return json(env, { error: "The body is not valid JSON." }, 400);
    }
    const kind = row.type as ArtefactKind;
    const wrong = payloadProblem(kind, payload);
    if (wrong) return json(env, { error: wrong }, 400);

    try {
      // Same as every other write to an artefact: the mindmap it sits on moved.
      const stored = await writeArtefact(env, webActor(user.id), {
        nodeId: b,
        kind,
        payload,
        extra: [env.DB.prepare(`UPDATE boards SET updated_at = ? WHERE id = ?`).bind(now(), row.board_id)],
      });
      return json(env, { ok: true, ...stored.data });
    } catch (err: any) {
      if (err instanceof ArtefactTooLarge) return json(env, { error: err.message }, 413);
      throw err;
    }
  }

  // --- files: arbitrary uploads, singly and in folders ---------------------

  /*
   * Upload one file to a `file` or `folder` node.
   *
   * The metadata rides in headers rather than a multipart body so that the body
   * stays pure bytes and can go to R2 as a stream. Multipart would mean parsing
   * — and therefore buffering — the whole upload in the isolate, which is what
   * caps the size at memory rather than at a number we choose.
   *
   * `x-file-name` is URL-encoded, because a header is Latin-1 and filenames are
   * not.
   */
  if (a === "nodes" && b && c === "files" && m === "POST") {
    {
      const deny = await requireNodeWrite(env, user, b);
      if (deny) return deny;
    }
    const node = await env.DB.prepare(`SELECT type, title FROM nodes WHERE id = ?`)
      .bind(b)
      .first<{ type: string; title: string }>();
    if (!node || !isFileKind(node.type)) return json(env, { error: "not a file node" }, 400);

    const decode = (raw: string | null) => {
      if (!raw) return "";
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    };
    const name = decode(req.headers.get("x-file-name"));
    const description = decode(req.headers.get("x-file-description"));
    const contentType = (req.headers.get("content-type") ?? "application/octet-stream")
      .split(";")[0]
      .trim();
    const size = Number(req.headers.get("content-length") ?? 0);

    if (!name) return json(env, { error: "x-file-name is required" }, 400);
    if (!req.body) return json(env, { error: "no body" }, 400);

    // A `file` node holds one file. Uploading a second is not a merge, it is
    // almost certainly the wrong node — say so rather than quietly growing a
    // shape the editor does not render.
    if (node.type === "file" && (await filesOf(env, b)).length)
      return json(
        env,
        { error: "That node already holds a file. Use a folder to keep several." },
        409,
      );

    /*
     * Buffer only what we mean to read.
     *
     * A stream can be consumed once, so whether to extract a text snippet has
     * to be decided before the body is touched at all. Everything else goes
     * straight through and is never whole in memory.
     */
    const buffered = wantsSnippet(name, contentType, size);
    try {
      const row = await storeFile(env, {
        nodeId: b,
        kind: node.type,
        title: node.title,
        name,
        contentType,
        description,
        size,
        uploadedBy: user.id,
        actor: webActor(user.id),
        source: buffered ? await req.arrayBuffer() : req.body,
      });
      const refreshed = await env.DB.prepare(`SELECT data, body FROM nodes WHERE id = ?`)
        .bind(b)
        .first<{ data: string; body: string }>();
      return json(
        env,
        { file: toMeta(row), data: JSON.parse(refreshed?.data ?? "{}"), body: refreshed?.body ?? "" },
        201,
      );
    } catch (err: any) {
      if (err instanceof FileError) return json(env, { error: err.message }, err.status);
      throw err;
    }
  }

  /*
   * List a node's files, each with a signed download URL.
   *
   * The URLs are minted here, where the session says who is asking and
   * `nodeRole` says what they may do. The download origin has no session and
   * re-checks only the signature — see mindbox.ts.
   */
  if (a === "nodes" && b && c === "files" && m === "GET") {
    const role = await nodeRole(env.DB, user.id, b);
    if (!role) return json(env, { error: "not found" }, 404);

    const rows = await filesOf(env, b);
    const files = await Promise.all(
      rows.map(async (row) => ({ ...toMeta(row), url: await fileUrl(env, row.id, mindboxOrigin(env, req)) })),
    );
    return json(env, { files });
  }

  /* Remove one file. The bytes are filed, not destroyed — see r2trash.ts. */
  if (a === "files" && b && m === "DELETE") {
    const row = await fileById(env, b);
    if (!row) return json(env, { error: "not found" }, 404);
    {
      const deny = await requireNodeWrite(env, user, row.node_id);
      if (deny) return deny;
    }
    const node = await env.DB.prepare(`SELECT type, title FROM nodes WHERE id = ?`)
      .bind(row.node_id)
      .first<{ type: string; title: string }>();
    if (!node || !isFileKind(node.type)) return json(env, { error: "not found" }, 404);

    await removeFile(env, row, node.type, node.title, webActor(user.id));
    return json(env, { ok: true });
  }

  /* Rename a file, or rewrite the one line that makes it findable. */
  if (a === "files" && b && m === "PATCH") {
    const row = await fileById(env, b);
    if (!row) return json(env, { error: "not found" }, 404);
    {
      const deny = await requireNodeWrite(env, user, row.node_id);
      if (deny) return deny;
    }
    const p = await req.json<any>();
    const name = typeof p.name === "string" ? p.name.trim().slice(0, 300) : row.name;
    const description =
      typeof p.description === "string" ? p.description.trim().slice(0, 1_000) : row.description;
    if (!name) return json(env, { error: "A file needs a name." }, 400);

    await env.DB.prepare(`UPDATE files SET name = ?, description = ? WHERE id = ?`)
      .bind(name, description, b)
      .run();

    const node = await env.DB.prepare(`SELECT type, title FROM nodes WHERE id = ?`)
      .bind(row.node_id)
      .first<{ type: string; title: string }>();
    if (node && isFileKind(node.type))
      await refreshFileNode(env, row.node_id, node.type, node.title, webActor(user.id));
    return json(env, { ok: true });
  }

  if (a === "nodes" && b && m === "DELETE") {
    {
      const deny = await requireNodeWrite(env, user, b);
      if (deny) return deny;
    }
    // Archive before deleting, while the row and its edges still exist. Edges
    // carry ON DELETE CASCADE on both endpoints (migration 0011), so removing
    // the node takes its links with it — including any reaching onto another
    // mindmap — and chunk rows go the same way (0017). The archive captures the
    // edges so a restore brings back a connected card rather than a stranded
    // one. R2 objects are filed in the same step; nothing cascades into R2.
    await archiveNode(env, user.id, b);
    await env.DB.prepare(`DELETE FROM nodes WHERE id = ?`).bind(b).run();
    // Vectors do not cascade — they live in Vectorize, which knows nothing about
    // this delete. Left behind, they keep returning a card that no longer
    // exists; the id survives retrieval and dies at the D1 join, so the symptom
    // is a recall that quietly returns fewer results than it found.
    await removeCards(env, [b]);
    return json(env, { ok: true });
  }


  // --- images: pasted or dropped into a card's document -------------------

  if (a === "images" && !b && m === "POST") {
    const type = req.headers.get("content-type") ?? "application/octet-stream";
    if (!type.startsWith("image/")) return json(env, { error: "not an image" }, 415);
    const ext = type.split("/")[1]?.split("+")[0] ?? "bin";
    const key = `${id()}.${ext}`;
    await env.IMAGES.put(key, req.body, { httpMetadata: { contentType: type } });
    return json(env, { key, url: `${issuerOf(req, env)}/api/images/${key}` }, 201);
  }

  /*
   * Serve an image.
   *
   * The two extra headers are not decoration. `image/*` includes
   * `image/svg+xml`, and an SVG is a document: navigated to directly it runs
   * its own script, on this origin, beside the `HttpOnly` session cookie that
   * a same-origin `fetch("/api/boards", { credentials: "include" })` attaches
   * by itself. Upload one to your own account, send the link to someone signed
   * in, and it reads their mindmaps — there is no ownership check here, because
   * the key is the capability.
   *
   * The CSP is what closes it: as a subresource in an `<img>` a document CSP is
   * irrelevant and the image still renders, and as a navigated document it gets
   * `default-src 'none'` and a sandbox, so nothing runs. `nosniff` stops the
   * same trick via a mislabelled content type.
   *
   * Newly uploaded files avoid this entirely by going out through the mindbox
   * origin. Images predate that and are still linked by URL from inside card
   * documents, so they are fixed in place rather than moved.
   */
  if (a === "images" && b && m === "GET") {
    const obj = await env.IMAGES.get(b);
    if (!obj) return new Response("not found", { status: 404, headers: cors(env) });
    return new Response(obj.body, {
      headers: {
        "content-type": obj.httpMetadata?.contentType ?? "application/octet-stream",
        "cache-control": "public, max-age=31536000, immutable",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        "x-content-type-options": "nosniff",
        ...cors(env),
      },
    });
  }

  // --- edges ---------------------------------------------------------------

  // An edge is between two cards, not on a board. Ownership is checked at both
  // ends, which is also what permits the two ends to be on different mindmaps.
  if (a === "edges" && !b && m === "POST") {
    const p = await req.json<any>();
    if (!(await canWriteNode(env, user, p.source_id)) || !(await canWriteNode(env, user, p.target_id)))
      return json(env, { error: "not found" }, 404);
    const edge = {
      id: p.id ?? id(),
      source_id: p.source_id,
      target_id: p.target_id,
      label: p.label ?? "",
      created_at: now(),
      // which side of each card the link attaches to
      source_handle: p.source_handle ?? null,
      target_handle: p.target_handle ?? null,
    };
    /*
     * A plain INSERT: an id that is taken is never replaced. This used to be
     * INSERT OR REPLACE keyed on the caller's id, so anyone who had seen a
     * link's id could delete or rewrite it by "creating" it between their own
     * cards.
     *
     * The one thing that is allowed to meet an existing id is a retry: the
     * very same link sent again (a dropped response, a redo whose undo never
     * reached the server). It can only be answered with what is already stored
     * and changes nothing, and the caller has just been checked to be able to
     * write both ends, which is all that writing this link takes. Anything else
     * is a 409.
     */
    try {
      await env.DB.prepare(
        `INSERT INTO edges
           (id,source_id,target_id,label,created_at,source_handle,target_handle)
         VALUES (?,?,?,?,?,?,?)`,
      )
        .bind(...Object.values(edge))
        .run();
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      const prior = await env.DB.prepare(`SELECT * FROM edges WHERE id = ?`).bind(edge.id).first<any>();
      const same =
        prior &&
        prior.source_id === edge.source_id &&
        prior.target_id === edge.target_id &&
        prior.label === edge.label &&
        (prior.source_handle ?? null) === edge.source_handle &&
        (prior.target_handle ?? null) === edge.target_handle;
      if (same) return json(env, prior, 200);
      return json(env, { error: "A link with that id already exists." }, 409);
    }
    return json(env, edge, 201);
  }

  // Endpoints and attachment sides are editable, not just the label — an edge
  // drawn the wrong way round used to be permanent.
  if (a === "edges" && b && m === "PATCH") {
    if (!(await canWriteEdge(env, user, b))) return json(env, { error: "not found" }, 404);
    const p = await req.json<any>();
    // Moving an end onto a card is writing to that card's graph, so it needs
    // the same access creating a link there does.
    for (const end of [p.source_id, p.target_id])
      if (end !== undefined && !(await canWriteNode(env, user, end)))
        return json(env, { error: "not found" }, 404);
    const sets: string[] = [];
    const vals: unknown[] = [];
    for (const [key, column] of [
      ["label", "label"],
      ["source_id", "source_id"],
      ["target_id", "target_id"],
      ["source_handle", "source_handle"],
      ["target_handle", "target_handle"],
    ] as const) {
      if (p[key] !== undefined) {
        sets.push(`${column} = ?`);
        vals.push(p[key]);
      }
    }
    if (!sets.length) return json(env, { ok: true });
    vals.push(b);
    await env.DB.prepare(`UPDATE edges SET ${sets.join(", ")} WHERE id = ?`)
      .bind(...vals)
      .run();
    return json(env, { ok: true });
  }

  if (a === "edges" && b && m === "DELETE") {
    if (!(await canWriteEdge(env, user, b))) return json(env, { error: "not found" }, 404);
    await env.DB.prepare(`DELETE FROM edges WHERE id = ?`).bind(b).run();
    return json(env, { ok: true });
  }

  // --- research: dispatch / resume a Claude session for a card -------------

  if (a === "nodes" && b && c === "research" && m === "POST") {
    const { brief } = await req.json<any>();
    if (!env.ANTHROPIC_API_KEY && !env.ANTHROPIC_AUTH_TOKEN)
      return json(env, { error: "no Anthropic credentials configured" }, 501);
    if (!env.ANTHROPIC_AGENT_ID || !env.ANTHROPIC_ENVIRONMENT_ID)
      return json(env, { error: "run `npm run setup` to create agent + env" }, 501);

    const client = anthropicFor(env);
    const node = await env.DB.prepare(`SELECT * FROM nodes WHERE id = ?`)
      .bind(b)
      .first<any>();
    if (!node) return json(env, { error: "no such node" }, 404);

    // resume if this card already has a thread
    const existing = await env.DB.prepare(
      `SELECT * FROM sessions WHERE node_id = ? ORDER BY created_at DESC LIMIT 1`,
    )
      .bind(b)
      .first<any>();

    if (existing?.anthropic_session_id) {
      await client.sendMessage(existing.anthropic_session_id, brief);
      await env.DB.prepare(
        `UPDATE sessions SET status='running', updated_at=? WHERE id=?`,
      )
        .bind(now(), existing.id)
        .run();
      return json(env, { session: existing, resumed: true });
    }


    const remote = await client.createSession({
      agentId: env.ANTHROPIC_AGENT_ID,
      environmentId: env.ANTHROPIC_ENVIRONMENT_ID,
      title: node.title || "Research",
      brief,
      repos: [],
      githubToken: env.GITHUB_TOKEN,
    });

    const session = {
      id: id(),
      node_id: b,
      anthropic_session_id: remote.id,
      status: remote.status ?? "running",
      created_at: now(),
      updated_at: now(),
    };
    await env.DB.prepare(
      `INSERT INTO sessions (id,node_id,anthropic_session_id,status,created_at,updated_at)
       VALUES (?,?,?,?,?,?)`,
    )
      .bind(...Object.values(session))
      .run();
    return json(env, { session, resumed: false }, 201);
  }

  // poll a card's thread (webhook is the fast path; this is the reconcile)
  if (a === "nodes" && b && c === "research" && m === "GET") {
    const session = await env.DB.prepare(
      `SELECT * FROM sessions WHERE node_id = ? ORDER BY created_at DESC LIMIT 1`,
    )
      .bind(b)
      .first<any>();
    if (!session) return json(env, { session: null, text: "", outputs: [] });
    if (!env.ANTHROPIC_API_KEY) return json(env, { session, text: "", outputs: [] });

    const client = anthropicFor(env);
    const sid = session.anthropic_session_id;
    const [remote, events] = await Promise.all([
      client.getSession(sid),
      client.listEvents(sid),
    ]);

    let outputs: any[] = [];
    if (remote.status === "idle" || remote.status === "terminated") {
      outputs = (await client.listOutputs(sid).catch(() => ({ data: [] }))).data ?? [];
    }

    if (remote.status !== session.status) {
      await env.DB.prepare(`UPDATE sessions SET status=?, updated_at=? WHERE id=?`)
        .bind(remote.status, now(), session.id)
        .run();
    }

    return json(env, {
      session: { ...session, status: remote.status },
      text: textFromEvents(events.data ?? []),
      outputs,
    });
  }

  // --- webhook -------------------------------------------------------------
  // NOTE: raw body only — .json() would re-serialise and break the HMAC.
  // Signature verification is TODO; see DESIGN.md §5.

  if (a === "webhooks" && b === "anthropic" && m === "POST") {
    const raw = await req.text();
    const evt = JSON.parse(raw);
    const sid = evt?.data?.id;
    if (!sid) return json(env, { ok: true });

    const session = await env.DB.prepare(
      `SELECT * FROM sessions WHERE anthropic_session_id = ?`,
    )
      .bind(sid)
      .first<any>();
    if (!session) return json(env, { ok: true });

    // anthropic_event_id is UNIQUE -> INSERT OR IGNORE dedupes retries
    await env.DB.prepare(
      `INSERT OR IGNORE INTO events (id,session_id,anthropic_event_id,type,payload,created_at)
       VALUES (?,?,?,?,?,?)`,
    )
      .bind(id(), session.id, evt.id, evt.data.type, raw, now())
      .run();

    const status = evt.data.type.replace("session.status_", "");
    await env.DB.prepare(`UPDATE sessions SET status=?, updated_at=? WHERE id=?`)
      .bind(status, now(), session.id)
      .run();

    return json(env, { ok: true });
  }

  return json(env, { error: "not found" }, 404);
}



/*
 * Access checks.
 *
 * These used to answer one question — is this yours — and every caller treated
 * the answer as permission to do anything. Now they answer "what role do you
 * hold", and each caller has to say what it needs. The `canRead`/`canWrite`
 * split is the whole point: a viewer on a shared mindmap passes the first and
 * must fail the second.
 *
 * Kept as thin wrappers over `access.ts` rather than inlined, so a call site
 * reads as an intent ("may this request write here") rather than as a role
 * comparison every reader has to decode.
 */

/*
 * Refusals that tell the truth.
 *
 * Returning "not found" for everything was right when the only question was
 * ownership: you either owned it or it may as well not exist. Now a viewer on a
 * shared mindmap can see the thing perfectly well, and answering "not found" to
 * their edit would be a lie they can disprove by looking at the screen.
 *
 * So: 404 when you cannot see it at all, 403 with the reason when you can see
 * it but may not do this. The 404 still reveals nothing, because it is returned
 * exactly when there is nothing to reveal.
 */
async function requireBoardWrite(env: Env, user: SessionUser, boardId?: string) {
  if (!boardId) return json(env, { error: "not found" }, 404);
  const role = await boardRole(env.DB, user.id, boardId);
  if (canWrite(role)) return null;
  return role
    ? json(env, { error: "You have view-only access to this mindmap." }, 403)
    : json(env, { error: "not found" }, 404);
}

async function requireBoardAdmin(env: Env, user: SessionUser, boardId?: string) {
  if (!boardId) return json(env, { error: "not found" }, 404);
  const role = await boardRole(env.DB, user.id, boardId);
  if (canAdmin(role)) return null;
  return role
    ? json(env, { error: "Only the owner can do that." }, 403)
    : json(env, { error: "not found" }, 404);
}

async function requireNodeWrite(env: Env, user: SessionUser, nodeId: string) {
  const role = await nodeRole(env.DB, user.id, nodeId);
  if (canWrite(role)) return null;
  return role
    ? json(env, { error: "You have view-only access to this." }, 403)
    : json(env, { error: "not found" }, 404);
}

/** Did this statement fail on a primary key / unique constraint? */
function isUniqueViolation(err: unknown): boolean {
  return /UNIQUE constraint|PRIMARY KEY/i.test(String((err as Error)?.message ?? err));
}

/** May this user read this mindmap at all? */
async function canReadBoard(env: Env, user: SessionUser, boardId?: string): Promise<boolean> {
  if (!boardId) return false;
  return (await boardRole(env.DB, user.id, boardId)) !== null;
}

/** May this user change what is on this mindmap? */
async function canWriteBoard(env: Env, user: SessionUser, boardId?: string): Promise<boolean> {
  if (!boardId) return false;
  return canWrite(await boardRole(env.DB, user.id, boardId));
}

/** May this user delete this mindmap, or manage who is on it? Owners and admins. */
async function canAdminBoard(env: Env, user: SessionUser, boardId?: string): Promise<boolean> {
  if (!boardId) return false;
  return canAdmin(await boardRole(env.DB, user.id, boardId));
}

async function canReadNode(env: Env, user: SessionUser, nodeId: string): Promise<boolean> {
  return (await nodeRole(env.DB, user.id, nodeId)) !== null;
}

async function canWriteNode(env: Env, user: SessionUser, nodeId: string): Promise<boolean> {
  return canWrite(await nodeRole(env.DB, user.id, nodeId));
}

/**
 * Edge access, via its endpoints — edges do not belong to a board.
 *
 * Both ends are checked, and an edge spanning two mindmaps needs the role on
 * both. Writing an edge you can only half-see would let you discover what is on
 * the other side by watching what succeeds.
 */
async function canWriteEdge(env: Env, user: SessionUser, edgeId: string): Promise<boolean> {
  const row = await env.DB.prepare(
    `SELECT sn.id AS source_node, tn.id AS target_node
       FROM edges e
       JOIN nodes sn ON sn.id = e.source_id
       JOIN nodes tn ON tn.id = e.target_id
      WHERE e.id = ?`,
  )
    .bind(edgeId)
    .first<{ source_node: string; target_node: string }>();
  if (!row) return false;
  const [a, b] = await Promise.all([
    nodeRole(env.DB, user.id, row.source_node),
    nodeRole(env.DB, user.id, row.target_node),
  ]);
  return canWrite(a) && canWrite(b);
}

// --- an organisation's domains, policy and SSO -------------------------------

/**
 * `/api/workspaces/:id/{security,domains,policy,sso,join}`. Who may do what is
 * decided in org-policy.ts (`guard`); what each does is in domains.ts, org-policy.ts and
 * sso.ts. Returns null for a shape that is not one of these, so routing carries on.
 */
async function orgSettingsRoute(req: Request, env: Env, seg: string[], user: SessionContext): Promise<Response | null> {
  const [, , ws, part, x, y] = seg;
  const m = req.method;
  const fail = (r: { status: number; code: string; error: string }) => json(env, { error: r.error, code: r.code }, r.status);
  const body = async () => ((await req.json<any>().catch(() => ({}))) ?? {}) as Record<string, any>;
  const origin = issuerOf(req, env);

  if (part === "join" && !x && m === "POST") {
    const r = await joinOrganisation(env, user, ws!);
    return r.ok ? json(env, r) : fail(r);
  }

  const need = part === "sso" ? "owner" : "admin";
  const g = async () => {
    const r = await guard(env, user.id, ws!, need);
    return r.ok ? null : fail(r);
  };

  if (part === "security" && !x && m === "GET") {
    return (await g()) ?? json(env, await securityOf(unscoped(env.DB), ws!, callbackUrl(origin)));
  }

  if (part === "domains") {
    if (!x && m === "POST") {
      return (await g()) ?? ((r) => (r.ok ? json(env, r.domain, 201) : fail(r)))(await addDomain(env.DB, ws!, user.id, (await body()).domain));
    }
    if (x && y === "verify" && m === "POST") {
      return (await g()) ?? ((r) => (r.ok ? json(env, { ok: true, domain: r.domain }) : fail(r)))(await verifyDomain(env, ws!, x));
    }
    if (x && !y && m === "DELETE") {
      const denied = await g();
      if (denied) return denied;
      return (await removeDomain(env.DB, ws!, x)) ? json(env, { ok: true }) : json(env, { error: "not found", code: "not_found" }, 404);
    }
  }

  if (part === "policy" && !x && m === "PUT") {
    const denied = await g();
    if (denied) return denied;
    const r = await setPolicy(env.DB, ws!, user.id, await body());
    return r.ok ? json(env, { policy: r.policy }) : fail(r);
  }

  if (part === "sso") {
    const denied = await g();
    if (denied) return denied;
    const summary = async () => ssoSummary(env.DB, ws!, callbackUrl(origin));
    if (!x && m === "PUT") {
      const r = await saveConfig(env, ws!, user.id, await body());
      return r.ok ? json(env, { sso: await summary() }) : fail(r);
    }
    if (!x && m === "DELETE") {
      await removeConfig(env, ws!, user.id);
      return json(env, { ok: true, sso: await summary() });
    }
    if (x === "test" && m === "POST") {
      const r = await startTest(env, ws!, user, origin);
      return r.ok ? json(env, { url: r.url }) : fail(r);
    }
    if (x === "enable" && m === "POST") {
      const r = await setEnabled(env, ws!, user.id, (await body()).enabled === true);
      return r.ok ? json(env, { ok: true, sso: await summary() }) : fail(r);
    }
    if (x === "enforce" && m === "POST") {
      const on = (await body()).enforced === true;
      if (on && !(await isEnabled(env.DB, ws!))) return fail({ status: 409, code: "sso_not_enabled", error: "Turn SSO on before requiring it." });
      await setEnforce(env.DB, ws!, user.id, on);
      return json(env, { ok: true, enforce_sso: on });
    }
  }
  return null;
}

// --- auth -------------------------------------------------------------------

async function authRoute(
  req: Request,
  env: Env,
  seg: string[],
  user: SessionContext | null,
  ctx: ExecutionContext,
): Promise<Response> {
  const [, , action] = seg; // ["api","auth",action,...]
  const m = req.method;
  const ip = clientIp(req, env);
  const body = async (): Promise<any> => (await req.json().catch(() => null)) ?? {};
  const tooMany = () =>
    new Response(JSON.stringify({ error: RATE_LIMITED, code: "rate_limited" }), {
      status: 429,
      headers: { "content-type": "application/json", "retry-after": "900", ...cors(env) },
    });
  /** Count an attempt against each limit; false as soon as one is used up. */
  const within = async (...checks: [Limit, string | null][]) => {
    for (const [limit, subject] of checks) if (!(await rateHit(env.DB, limit, subject))) return false;
    return true;
  };
  /** The Turnstile check, when the instance has one: a refusal to return, or null to carry on. */
  const challenge = async (token: unknown) => {
    const r = await verifyTurnstile(env, token, ip);
    return r.ok ? null : json(env, { error: r.error, code: r.code }, r.status);
  };
  /** Mail is sent after the response, so how long a request takes does not say whether an account exists. */
  const origin = env.APP_ORIGIN ?? issuerOf(req, env);

  if (action === "me" && m === "GET") {
    return json(env, {
      user: publicUser(user),
      googleEnabled: !!env.GOOGLE_CLIENT_ID,
      mode: readMode(env),
      // can this instance send mail, and has this user's address been proven
      emailEnabled: mailConfigured(env),
      emailVerified: user ? await isVerified(env.DB, user.id) : null,
      // the public key of the sign-up check, or null when it is off (turnstile.ts)
      turnstileSiteKey: turnstileSiteKey(env),
    });
  }

  if (action === "register" && m === "POST") {
    if (!(await within(["register_ip", ip]))) return tooMany();
    const { email, password, name, turnstileToken } = await body();
    const addr = String(email ?? "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr))
      return json(env, { error: "That doesn't look like an email address." }, 400);

    const problems = passwordProblems(String(password ?? ""));
    if (problems.length)
      return json(env, { error: "Your password needs " + problems.join(", ") + ".", problems }, 400);

    // After the cheap checks and the rate limit, before anything that costs: the
    // database lookups and the password hash.
    const refused = await challenge(turnstileToken);
    if (refused) return refused;

    const existing = await env.DB.prepare(`SELECT id FROM users WHERE email = ?`)
      .bind(addr)
      .first();

    /*
     * With mail, sign-up gives the same answer for an address that is taken as
     * for a new one, so it cannot be used to find out who has an account (see
     * docs/SIGNUP.md): the same status and body, no session either way, and the
     * difference reaches only the address's owner, by email. Without mail there
     * is nobody to tell, so a taken address is still refused outright, as it
     * always was; that is the one place the question can still be asked.
     */
    const mail = mailConfigured(env);
    if (existing && !mail)
      return json(env, { error: "An account with that email already exists." }, 409);

    // Closed sign-up refuses a stranger whether or not they hold an account.
    const way = await signupAllowed(env, addr);
    if (!way) return json(env, { error: SIGNUP_CLOSED }, 403);

    // The hash is spent for a taken address too, so the time it takes says nothing.
    noteHash(env, addr);
    const { hash, salt } = await hashPassword(password);

    if (mail) {
      let taken = !!existing;
      if (!taken) {
        const uid = id();
        try {
          // As below: the first account on a closed instance is decided by the insert.
          const made = await env.DB.prepare(
            `INSERT INTO users (id,email,name,password_hash,password_salt,created_at,updated_at)
             SELECT ?1,?2,?3,?4,?5,?6,?6
              WHERE ?7 = 0 OR NOT EXISTS (SELECT 1 FROM users)`,
          )
            .bind(uid, addr, String(name ?? "").trim(), hash, salt, now(), way === "first" ? 1 : 0)
            .run();
          if ((made.meta?.changes ?? 0) < 1) return json(env, { error: SIGNUP_CLOSED }, 403);
          await ensurePersonalWorkspace(env.DB, uid);
          await createStarterBoard(env, uid, issuerOf(req, env));
          ctx.waitUntil(sendVerificationEmail(env, origin, uid, addr));
        } catch (err) {
          // Two sign-ups for one new address at once: the loser is a taken address.
          if (!/UNIQUE|constraint/i.test(String((err as Error)?.message))) throw err;
          taken = true;
        }
      }
      if (taken) ctx.waitUntil(sendSignupAttemptEmail(env, origin, addr));
      return json(env, { ok: true, confirm: "email" });
    }

    const uid = id();
    // The first account on a closed instance is the owner, so "there is no
    // account yet" must be decided by the insert itself, not by the read above:
    // two sign-ups arriving together both saw an empty table. One statement is
    // atomic, so exactly one of them inserts and the other changes nothing.
    const made = await env.DB.prepare(
      `INSERT INTO users (id,email,name,password_hash,password_salt,created_at,updated_at)
       SELECT ?1,?2,?3,?4,?5,?6,?6
        WHERE ?7 = 0 OR NOT EXISTS (SELECT 1 FROM users)`,
    )
      .bind(uid, addr, String(name ?? "").trim(), hash, salt, now(), way === "first" ? 1 : 0)
      .run();
    if ((made.meta?.changes ?? 0) < 1) return json(env, { error: SIGNUP_CLOSED }, 403);

    // The workspace first: the starter board references it, and `signIn` only
    // gets to creating one after this runs.
    await ensurePersonalWorkspace(env.DB, uid);

    // Awaited, not fire-and-forget: the redirect lands on /app immediately and
    // a board that appears a beat later reads as a bug. It cannot throw.
    await createStarterBoard(env, uid, issuerOf(req, env));
    return signIn(req, env, uid);
  }

  if (action === "login" && m === "POST") {
    const { email, password } = await body();
    const addr = String(email ?? "").trim().toLowerCase();
    // Failed attempts are what is counted, so a correct password is never locked out by its own successes.
    if ((await rateBlocked(env.DB, "login_email", addr)) || (await rateBlocked(env.DB, "login_ip", ip)))
      return tooMany();
    const row = await env.DB.prepare(
      `SELECT id, password_hash, password_salt FROM users WHERE email = ? AND status = 'active'`,
    )
      .bind(addr)
      .first<{ id: string; password_hash: string | null; password_salt: string | null }>();

    // Same message whether the account is missing, has no password (Google
    // only), or the password is wrong — don't leak which emails exist.
    const bad = async () => {
      await rateHit(env.DB, "login_email", addr);
      await rateHit(env.DB, "login_ip", ip);
      return json(env, { error: "Email or password is incorrect." }, 401);
    };
    // The same work whether or not the account has a password to check: without
    // it a missing account would answer visibly faster than a wrong password.
    if (!row?.password_hash || !row.password_salt) {
      noteHash(env, addr);
      const decoy = await decoyHash();
      await verifyPassword(String(password ?? ""), decoy.hash, decoy.salt);
      return await bad();
    }
    noteHash(env, addr);
    if (!(await verifyPassword(String(password ?? ""), row.password_hash, row.password_salt)))
      return await bad();

    return signIn(req, env, row.id);
  }

  // --- email verification and password reset -------------------------------
  // docs/EMAIL.md has the rules; the logic is in emailauth.ts.

  /** Spend the link from the verification email. POST, so a mail scanner that only fetches the page cannot use it up. */
  if (action === "verify-email" && m === "POST") {
    if (!(await within(["verify_ip", ip]))) return tooMany();
    const spent = await consumeToken(env.DB, (await body()).token, "verify");
    if (!spent) return json(env, { error: INVALID_LINK, code: "invalid_link" }, 400);
    await markVerified(env.DB, spent.userId, "email");
    return json(env, { ok: true });
  }

  if (action === "resend-verification" && m === "POST") {
    if (!user) return json(env, { error: "not signed in" }, 401);
    if (!mailConfigured(env)) return json(env, { error: UNCONFIGURED, code: "email_unconfigured" }, 501);
    if (await isVerified(env.DB, user.id)) return json(env, { ok: true, alreadyVerified: true });
    if (!(await within(["resend_user", user.id], ["resend_ip", ip]))) return tooMany();
    const refused = await challenge((await body()).turnstileToken);
    if (refused) return refused;
    ctx.waitUntil(sendVerificationEmail(env, origin, user.id, user.email));
    return json(env, { ok: true });
  }

  /**
   * Always the same answer for an address with an account and one without, and
   * the rate limit counts the address either way, so nothing here says which
   * addresses exist.
   */
  if (action === "forgot-password" && m === "POST") {
    if (!mailConfigured(env)) return json(env, { error: UNCONFIGURED, code: "email_unconfigured" }, 501);
    const asked = await body();
    const addr = String(asked.email ?? "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr))
      return json(env, { error: "That doesn't look like an email address." }, 400);
    if (!(await within(["forgot_email", addr], ["forgot_ip", ip]))) return tooMany();
    const refused = await challenge(asked.turnstileToken);
    if (refused) return refused;
    const row = await env.DB.prepare(`SELECT id FROM users WHERE email = ? AND status = 'active'`)
      .bind(addr)
      .first<{ id: string }>();
    if (row) ctx.waitUntil(sendResetEmail(env, origin, row.id, addr));
    return json(env, { ok: true });
  }

  if (action === "reset-password" && m === "POST") {
    if (!(await within(["reset_ip", ip]))) return tooMany();
    const { token, password } = await body();
    const out = await resetPassword(env.DB, token, password);
    if (!out.ok)
      return json(env, { error: out.error, ...(out.problems ? { problems: out.problems } : { code: "invalid_link" }) }, out.status);
    return json(env, { ok: true });
  }

  /**
   * Harnesses this account has connected over MCP.
   *
   * Grouped by client, not by token: refresh rotation mints a new row every
   * time Claude Code refreshes, so a raw token list would show the same
   * connection a dozen times and make "which of these is my laptop?"
   * unanswerable.
   */
  if (action === "connections" && m === "GET") {
    if (!user) return json(env, { error: "not signed in" }, 401);
    const { results } = await env.DB.prepare(
      `SELECT c.client_id, c.client_name,
              COUNT(*)          AS tokens,
              MIN(t.created_at) AS first_seen,
              MAX(t.created_at) AS last_seen,
              MAX(t.scope)      AS scope
         FROM oauth_tokens t JOIN oauth_clients c ON c.client_id = t.client_id
        WHERE t.user_id = ? AND t.revoked = 0 AND t.expires_at > ?
        GROUP BY c.client_id
        ORDER BY last_seen DESC`,
    )
      .bind(user.id, now())
      .all();
    return json(env, results ?? []);
  }

  /** Revoke every live token for one client — "disconnect this app". */
  if (action === "connections" && seg[3] && m === "DELETE") {
    if (!user) return json(env, { error: "not signed in" }, 401);
    const { meta } = await env.DB.prepare(
      `UPDATE oauth_tokens SET revoked = 1 WHERE user_id = ? AND client_id = ? AND revoked = 0`,
    )
      .bind(user.id, seg[3])
      .run();
    return json(env, { ok: true, revoked: meta?.changes ?? 0 });
  }

  if (action === "logout" && m === "POST") {
    await destroySession(env.DB, readCookie(req, SESSION_COOKIE));
    return new Response(JSON.stringify({ ok: true }), {
      headers: {
        "content-type": "application/json",
        "set-cookie": clearCookie(req),
        ...cors(env),
      },
    });
  }


  // --- SSO ------------------------------------------------------------------
  // "Sign in with SSO": an address names an organisation by its verified domain,
  // and its provider does the rest. See sso.ts and docs/SSO.md.

  if (action === "sso" && seg[3] === "start" && m === "POST") {
    if (readMode(env) === "personal")
      return json(env, { error: "This install is personal: SSO is for organisations.", code: "team_spaces_disabled" }, 403);
    const body = await req.json<any>().catch(() => ({}));
    const r = await startLogin(env, body?.email, body?.next, issuerOf(req, env));
    return r.ok ? json(env, { url: r.url }) : json(env, { error: r.error, code: r.code }, r.status);
  }

  if (action === "sso" && seg[3] === "callback" && m === "GET") {
    const url = new URL(req.url);
    const appOrigin = env.APP_ORIGIN ?? url.origin;
    if (readMode(env) === "personal")
      return Response.redirect(`${appOrigin}/login?error=${encodeURIComponent("SSO is not available on a personal install.")}`, 302);
    const fail = (why: string) => Response.redirect(`${appOrigin}/login?error=${encodeURIComponent(why)}`, 302);

    const done = await completeSso(env, url.searchParams, issuerOf(req, env));

    // The owner's "Test" step: it ends in the app, with the result in the address.
    if (done.purpose === "test") {
      const back = (q: string) => Response.redirect(`${appOrigin}/app?${q}`, 302);
      if (!done.ok) return back(`sso_test=failed&reason=${encodeURIComponent(done.error)}`);
      if (!user || user.id !== done.userId) return back(`sso_test=failed&reason=${encodeURIComponent("Sign in as the person who started the test.")}`);
      return back("sso_test=ok");
    }
    if (!done.ok) return fail(done.error);

    const { claims, workspaceId, issuer } = done;
    const email = claims.email.trim().toLowerCase();
    const found = await resolveIdentity(env.DB, workspaceId, issuer, claims);
    if (found.kind === "conflict") return fail("That account is already linked to a different sign-in at your identity provider.");

    let uid: string;
    if (found.kind === "user") {
      uid = found.userId;
      // Same rule as Google: an account whose address was never proven may have
      // been made by someone else who typed it in. The identity provider now
      // vouches for the address, so the account goes to its real owner: the
      // password that was set on it is removed and the sessions are ended. Only
      // where the instance can send email: without it nobody can confirm an
      // address, so "unconfirmed" says nothing (as for invitations, mayClaimInvites).
      const held = await env.DB.prepare(`SELECT email, email_verified_at AS verified FROM users WHERE id = ?`)
        .bind(uid)
        .first<{ email: string; verified: number | null }>();
      if (mailConfigured(env) && held && !held.verified && held.email.toLowerCase() === email) {
        await env.DB.prepare(`UPDATE users SET password_hash = NULL, password_salt = NULL WHERE id = ?`).bind(uid).run();
        await revokeAccess(env.DB, uid);
      }
    } else {
      // The mode's sign-up rules apply as for any other way in. One addition: in
      // org mode the organisation is the instance, and a person its identity
      // provider vouches for, on a domain it has proven, may have an account.
      // Having one joins nothing: that is Join, or an invitation.
      const way = (await signupAllowed(env, email)) || (readMode(env) === "org" ? "open" : false);
      if (!way) return fail(SIGNUP_CLOSED);
      uid = id();
      const made = await env.DB.prepare(
        `INSERT INTO users (id,email,name,avatar_url,created_at,updated_at)
         SELECT ?1,?2,?3,?4,?5,?5
          WHERE ?6 = 0 OR NOT EXISTS (SELECT 1 FROM users)`,
      )
        .bind(uid, email, String(claims.name ?? ""), typeof claims.picture === "string" ? claims.picture : null, now(), way === "first" ? 1 : 0)
        .run();
      if ((made.meta?.changes ?? 0) < 1) return fail(SIGNUP_CLOSED);
      await ensurePersonalWorkspace(env.DB, uid);
      await createStarterBoard(env, uid, issuerOf(req, env));
    }
    await linkIdentity(env.DB, workspaceId, issuer, claims, uid);
    // The provider vouched for this address (completeSso refuses an unverified
    // one), so it is confirmed, as when Google says so. Only if it is the account's.
    const account = await env.DB.prepare(`SELECT email FROM users WHERE id = ?`).bind(uid).first<{ email: string }>();
    if (account?.email.toLowerCase() === email) await markVerified(env.DB, uid, "sso");

    const { token, expiresAt } = await createSession(env.DB, uid, req.headers.get("user-agent") ?? undefined, {
      provenVia: "sso",
      ssoWorkspaceId: workspaceId,
    });
    return new Response(null, {
      status: 302,
      headers: {
        location: landingUrl(done.redirectTo, appOrigin, url.origin),
        "set-cookie": sessionCookie(req, token, Math.floor((expiresAt - Date.now()) / 1000)),
      },
    });
  }

  // --- Google OAuth ---------------------------------------------------------
  // Authorization-code flow. The `state` row is single-use and short-lived,
  // which is what stops a third party replaying our callback.

  // `!seg[3]`: without it this branch also answered /google/callback, sent the
  // browser back to Google, and the callback below was never reached.
  if (action === "google" && !seg[3] && m === "GET") {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET)
      return json(env, { error: "Google sign-in isn't configured." }, 501);

    const url = new URL(req.url);
    const state = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO oauth_states (state,redirect_to,created_at,expires_at) VALUES (?,?,?,?)`,
    )
      .bind(state, url.searchParams.get("next") ?? "/app", now(), now() + 600_000)
      .run();

    const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    auth.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
    auth.searchParams.set("redirect_uri", `${url.origin}/api/auth/google/callback`);
    auth.searchParams.set("response_type", "code");
    auth.searchParams.set("scope", "openid email profile");
    auth.searchParams.set("state", state);
    auth.searchParams.set("prompt", "select_account");
    return Response.redirect(auth.toString(), 302);
  }

  if (action === "google" && seg[3] === "callback" && m === "GET") {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET)
      return json(env, { error: "Google sign-in isn't configured." }, 501);

    const url = new URL(req.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const appOrigin = env.APP_ORIGIN ?? url.origin;
    const fail = (why: string) =>
      Response.redirect(`${appOrigin}/login?error=${encodeURIComponent(why)}`, 302);

    if (!code || !state) return fail("Google sign-in was cancelled.");

    // single use: consume the state row before doing anything with the code
    const row = await env.DB.prepare(
      `SELECT redirect_to FROM oauth_states WHERE state = ? AND expires_at > ?`,
    )
      .bind(state, now())
      .first<{ redirect_to: string }>();
    await env.DB.prepare(`DELETE FROM oauth_states WHERE state = ?`).bind(state).run();
    if (!row) return fail("That sign-in link expired. Try again.");

    const tokenRes = await fetch(env.GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${url.origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) return fail("Google rejected the sign-in.");
    const { id_token } = await tokenRes.json<{ id_token?: string }>();
    if (!id_token) return fail("Google didn't return an identity token.");

    // Verify via Google's tokeninfo endpoint rather than checking the JWT
    // signature ourselves — the code was just exchanged over TLS with our
    // client secret, so this is about validating claims, not transport.
    const infoRes = await fetch(
      `${env.GOOGLE_TOKENINFO_URL ?? "https://oauth2.googleapis.com/tokeninfo"}?id_token=${encodeURIComponent(id_token)}`,
    );
    if (!infoRes.ok) return fail("Couldn't verify the Google account.");
    const info = await infoRes.json<any>();
    if (info.aud !== env.GOOGLE_CLIENT_ID) return fail("That token wasn't issued for this app.");
    if (info.email_verified === "false" || info.email_verified === false)
      return fail("That Google account has no verified email.");

    const email = String(info.email ?? "").toLowerCase();
    const sub = String(info.sub ?? "");
    if (!email || !sub) return fail("Google didn't return an email address.");

    // Google vouches for the address only when it says so outright.
    const googleVerified = info.email_verified === true || info.email_verified === "true";

    // Match on google_sub first, then fall back to email so an existing
    // password account links rather than duplicating.
    let existing = await env.DB.prepare(`SELECT id, email FROM users WHERE google_sub = ? AND status = 'active'`)
      .bind(sub)
      .first<{ id: string; email: string }>();
    if (!existing) {
      const byEmail = await env.DB.prepare(
        `SELECT id, email, email_verified_at AS verified FROM users WHERE email = ? AND status = 'active'`,
      )
        .bind(email)
        .first<{ id: string; email: string; verified: number | null }>();
      // Linking by address needs Google to have verified it; otherwise anyone
      // could take over an account by presenting its email from elsewhere.
      if (byEmail && !googleVerified) return fail("That Google account has no verified email.");
      if (byEmail) {
        existing = byEmail;
        await env.DB.prepare(`UPDATE users SET google_sub = ?, updated_at = ? WHERE id = ?`)
          .bind(sub, now(), byEmail.id)
          .run();
        // An account whose address was never proven may have been made by
        // someone else who typed it in. Its password is theirs: remove it and
        // end their sessions, so the real owner is the only one left in.
        if (!byEmail.verified) {
          await env.DB.prepare(`UPDATE users SET password_hash = NULL, password_salt = NULL WHERE id = ?`)
            .bind(byEmail.id)
            .run();
          await revokeAccess(env.DB, byEmail.id);
        }
      }
    }
    if (existing && googleVerified && existing.email === email) await markVerified(env.DB, existing.id, "google");

    let uid = existing?.id;
    if (!uid) {
      const way = await signupAllowed(env, email);
      if (!way) return fail(SIGNUP_CLOSED);
      uid = id();
      // Same guard as password sign-up: the first account is decided by the insert.
      const made = await env.DB.prepare(
        `INSERT INTO users (id,email,name,avatar_url,google_sub,created_at,updated_at)
         SELECT ?1,?2,?3,?4,?5,?6,?6
          WHERE ?7 = 0 OR NOT EXISTS (SELECT 1 FROM users)`,
      )
        .bind(uid, email, String(info.name ?? ""), info.picture ?? null, sub, now(), way === "first" ? 1 : 0)
        .run();
      if ((made.meta?.changes ?? 0) < 1) return fail(SIGNUP_CLOSED);
      if (googleVerified) await markVerified(env.DB, uid, "google");
      // The workspace first: the starter board references it (same order as
      // register). Only inside this branch: `existing` means a returning
      // account, and a second Google sign-in is not a signup.
      await ensurePersonalWorkspace(env.DB, uid);
      await createStarterBoard(env, uid, issuerOf(req, env));
    }

    // Google has just vouched for `email`; that proves the address for this
    // session only if it is the account's address (matched by `google_sub`, the
    // account's may differ). Domain auto-join asks for this proof (org-policy.ts).
    const account = await env.DB.prepare(`SELECT email FROM users WHERE id = ?`).bind(uid).first<{ email: string }>();
    const { token, expiresAt } = await createSession(
      env.DB,
      uid,
      req.headers.get("user-agent") ?? undefined,
      account?.email.toLowerCase() === email ? { provenVia: "google" } : {},
    );
    return new Response(null, {
      status: 302,
      headers: {
        location: landingUrl(row.redirect_to, appOrigin, url.origin),
        "set-cookie": sessionCookie(req, token, Math.floor((expiresAt - Date.now()) / 1000)),
      },
    });
  }

  return json(env, { error: "not found" }, 404);
}

/**
 * Where to send the browser after Google signs someone in.
 *
 * Usually a path on the app. But when the OAuth authorize endpoint bounced the
 * user through sign-in, it's an absolute URL back to *this* origin so the
 * authorization request can resume. Anything absolute that isn't one of our
 * own origins is discarded — an attacker-supplied `next` must never become an
 * open redirect.
 */
function landingUrl(next: string, appOrigin: string, selfOrigin: string): string {
  if (/^https?:\/\//i.test(next)) {
    try {
      const target = new URL(next);
      if (target.origin === selfOrigin || target.origin === appOrigin) return target.toString();
    } catch {
      /* fall through */
    }
    return `${appOrigin}/app`;
  }
  return `${appOrigin}${next.startsWith("/") ? next : "/app"}`;
}

/** A fixed hash to check a password against when there is no account to check it against (login). */
let decoy: Promise<{ hash: string; salt: string }> | null = null;
const decoyHash = () => (decoy ??= hashPassword("decoy-password-never-matches", "0".repeat(32)));

/** Issue a session cookie for a user id. */
async function signIn(req: Request, env: Env, userId: string): Promise<Response> {
  const { token, expiresAt } = await createSession(
    env.DB,
    userId,
    req.headers.get("user-agent") ?? undefined,
  );
  const user = await env.DB.prepare(
    `SELECT id,email,name,avatar_url FROM users WHERE id = ?`,
  )
    .bind(userId)
    .first<{ id: string; email: string }>();

  /*
   * Everything an account needs to exist properly, done here for the ways in
   * that go through this function: register and password login.
   *
   * Invitations are deliberately not handled here. Signing in, by any route,
   * joins nothing: what is waiting for an address is read on demand
   * (`GET /api/invites`) and a person becomes a member by accepting it. The
   * Google callback creates its own session and never claimed invites either.
   *
   * Awaited rather than deferred. The response redirects straight to /app, and
   * a workspace that appears a beat later reads as a bug.
   */
  if (user?.email) await ensurePersonalWorkspace(env.DB, userId);

  return new Response(JSON.stringify({ user }), {
    status: 200,
    headers: {
      "content-type": "application/json",
      "set-cookie": sessionCookie(req, token, Math.floor((expiresAt - Date.now()) / 1000)),
      ...cors(env),
    },
  });
}

// --- helpers ---------------------------------------------------------------

/** API key or OAuth bearer token, whichever is configured. */
const anthropicFor = (env: Env) =>
  new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    authToken: env.ANTHROPIC_AUTH_TOKEN,
  });

/**
 * Labels come in as an array and go to SQLite as JSON.
 *
 * Trimmed, de-duplicated case-insensitively and capped. Free text means two
 * people (or an agent on two days) write "Auth" and "auth" and get two labels
 * that look identical in the rail and filter differently, so the dedupe is the
 * feature rather than tidiness.
 */
function normaliseLabels(input: unknown): string | null {
  if (input == null) return null;
  const list = Array.isArray(input) ? input : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const v = String(raw ?? "").trim().slice(0, 32);
    if (!v) continue;
    const key = v.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
    if (out.length >= 12) break;
  }
  return out.length ? JSON.stringify(out) : null;
}

/** Labels are stored as JSON; a bad row must not fail the whole board list. */
const parseLabels = (v: unknown): string[] => {
  if (typeof v !== "string" || !v) return [];
  try {
    const p = JSON.parse(v);
    return Array.isArray(p) ? p.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};

const hydrateBoard = (b: any) => ({ ...b, labels: parseLabels(b?.labels), pinned: !!b?.pinned });

const hydrateNode = (n: any) => ({ ...n, data: JSON.parse(n.data || "{}") });


/**
 * Who may create an account on this deployment.
 *
 * It is someone's own instance, and anyone who can sign up can spend their R2
 * and Workers AI quota. So: the first account is the owner, after that sign-up
 * needs a live invite for that address, unless `ALLOW_SIGNUPS=true`.
 */
async function signupAllowed(env: Env, email: string): Promise<"open" | "invite" | "first" | false> {
  if (env.ALLOW_SIGNUPS === "true") return "open";
  const any = await env.DB.prepare(`SELECT 1 AS x FROM users LIMIT 1`).first();
  if (!any) return "first";
  const invite = await env.DB.prepare(
    `SELECT 1 AS x FROM invites
      WHERE email = ? AND accepted_at IS NULL AND revoked = 0
        AND (expires_at IS NULL OR expires_at > ?) LIMIT 1`,
  )
    .bind(email.toLowerCase(), now())
    .first();
  return invite ? "invite" : false;
}
const SIGNUP_CLOSED =
  "Sign-up is closed on this mindmaps. Ask its owner to invite you, or set ALLOW_SIGNUPS=true to open it.";

/**
 * Parse a `nodes.data` blob without letting a bad one throw.
 *
 * The delete path reads this to find an image's R2 key. A row whose data is
 * malformed should cost a leaked object, not a failed delete of the card the
 * user actually asked to remove.
 */
const safeJson = (raw: string | null): any => {
  try {
    return JSON.parse(raw || "{}");
  } catch {
    return {};
  }
};
