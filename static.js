/* ============================================================================
   에이전트 협업 빌딩 · 정적 웹 배포판 (GitHub Pages)
   — 서버가 없다. 데이터는 PIN으로 잠근 AES-GCM 덩어리(locked.js) 하나뿐이고,
     PIN이 맞을 때만 브라우저 안에서 풀려 화면에 들어간다.
   — 이 파일에는 개인정보·평문 주소가 없다. 화면 코드와 잠금 상자만 있다.
   ============================================================================ */

/* ---------------------------------------------------------------
   1. 잠금 상자 풀기 (PBKDF2-SHA256 → AES-GCM 256)
   --------------------------------------------------------------- */
function b64bytes(b64) {
  const s = atob(b64);
  const a = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
  return a;
}

async function decryptPin(pin) {
  const L = window.__LOCKED__;
  if (!L) throw new Error("no-lockbox");
  if (!(window.crypto && crypto.subtle)) throw new Error("no-webcrypto");
  const base = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveKey"]
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: b64bytes(L.salt), iterations: L.iter, hash: "SHA-256" },
    base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]
  );
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64bytes(L.iv) }, key, b64bytes(L.ct)
  );
  return JSON.parse(new TextDecoder().decode(plain));
}

/* ---------------------------------------------------------------
   2. 서버 대신 — 화면 코드의 api 호출이 여기로 온다
   --------------------------------------------------------------- */
function STATIC_API(path, opts) {
  const method = ((opts && opts.method) || "GET").toUpperCase();
  if (method !== "GET") {
    showToast("보기 전용 화면입니다 · 승인·지시는 피클 앱에서 해 주세요");
    return Promise.resolve({
      ok: false,
      json: async () => ({ ok: false, error: "readonly" }),
      text: async () => ""
    });
  }
  const d = window.STATIC || {};
  const live = { ok: true, settalk_online: false, messages: [], agent_recent: {}, readonly: true };
  const table = { load: d.load, phones: d.phones, discover: d.discover, health: d.health, live };
  const body = table[String(path).split("?")[0]] || { ok: false };
  return Promise.resolve({
    ok: true,
    json: async () => body,
    text: async () => JSON.stringify(body)
  });
}

/* ---------------------------------------------------------------
   3. 원래 화면 코드의 서버 의존 부분을 '보기 전용'으로 바꾼다
   (앞 스크립트의 같은 이름 함수를 덮어쓴다)
   --------------------------------------------------------------- */
function serverReady() {
  showToast("보기 전용 화면입니다 · 승인·지시는 피클 앱에서 해 주세요");
  return false;
}

function applyConnState() {
  const cs = document.getElementById("confirm-sync");
  if (cs) {
    cs.classList.add("off");
    cs.textContent = STATE.syncKst ? `🔒 보기 전용 · ${STATE.syncKst} 스냅샷` : "🔒 보기 전용 · 스냅샷";
  }
  document.querySelectorAll("[data-write]").forEach((b) => { b.disabled = true; });
  const sa = document.getElementById("sync-ago");
  if (sa) sa.textContent = STATE.syncKst ? `스냅샷 ${String(STATE.syncKst).slice(0,5)}` : "스냅샷";
  const cbs = document.getElementById("cb-sync-t");
  if (cbs) cbs.textContent = "보기 전용";
  const cbsl = document.getElementById("cb-sync");
  if (cbsl) cbsl.classList.add("readonly");
}

function liveOfflineText() {
  return "💬 대화는 피클 앱에서";
}

async function runHealth(manual) {
  if (window.STATIC && window.STATIC.health) {
    STATE.health = window.STATIC.health;
    renderConn();
    renderAgentConn();
  }
  if (manual) showToast("정적 배포판입니다 · 실시간 연결 확인은 피클 앱에서");
}

async function pingAgentRow() {
  showToast("보기 전용 화면입니다 · 방 연결 확인은 피클 앱에서");
}

async function refreshAll(manual) {
  if (manual) showToast("정적 배포판입니다 · 최신 값은 피클 앱에서 확인해 주세요");
}

function renderConn() {
  const host = document.getElementById("conn-list");
  if (!host) return;
  const h = STATE.health;
  if (!h || !(h.checks || []).length) { host.innerHTML = `<div class="empty">–</div>`; return; }
  host.innerHTML = h.checks.map((c) => `
    <div class="conn-row">
      <span class="conn-ic">${CONN_IC[c.id] || "🔗"}</span>
      <span class="conn-main">
        <span class="conn-name">${esc(c.name)}<span class="sdot ${c.ok ? "" : "bad"}"></span></span>
        <span class="conn-det">${esc(c.detail || "")}</span>
      </span>
      <span class="conn-ms ${c.ok ? "ok" : "bad"}">${c.ok ? "스냅샷" : "확인 안 함"}</span>
    </div>`).join("");
  const t = document.getElementById("conn-time");
  if (t) t.textContent = h.tested_at_kst ? `${h.tested_at_kst} 기준` : "–";
  const pc = document.getElementById("phone-count");
  if (pc) pc.textContent = "보기 전용";
}

function renderLive() {
  const host = document.getElementById("live-list");
  if (host) {
    host.innerHTML = `<div class="empty">정적 배포판에서는 실시간 대화를 불러오지 않습니다.<br>지시·대화는 피클 앱에서 이어집니다.</div>`;
  }
  const meta = document.getElementById("live-meta");
  if (meta) meta.textContent = "보기 전용";
  const pill = document.getElementById("live-pill");
  if (pill) pill.textContent = liveOfflineText();
}

/* ---------------------------------------------------------------
   4. 잠금이 풀린 뒤 화면 채우기
   --------------------------------------------------------------- */
function bootStatic() {
  const d = window.STATIC;
  if (!d) return;
  applyLoad(d.load || { ok: true });

  STATE.phones = (d.phones && d.phones.apps) || [];
  STATE.phoneNote = (d.phones && d.phones.note) || "";
  renderPhones();

  STATE.discovered = d.discover || {};
  STATE.online = d.discover ? d.discover.online_count : null;
  const dp = document.getElementById("discover-pill");
  if (dp && d.discover) dp.textContent = `🔌 ${d.discover.online_count}/${d.discover.total} 인식`;

  STATE.health = d.health;
  renderConn();
  renderAgentConn();

  renderTargetChips();
  renderLive();
  renderRooms();
  renderHubStrip();
  updateBadge();
  drawMap();
  applyConnState();

  const at = (d.meta && d.meta.snapshot_at) || "";
  const pill = document.getElementById("live-pill");
  if (pill) pill.textContent = liveOfflineText();

  if (standAlone()) {
    const ib = document.getElementById("install-btn");
    if (ib) ib.style.display = "none";
  }
}

/* ---------------------------------------------------------------
   5. PIN 잠금 화면
   --------------------------------------------------------------- */
(function () {
  const el = document.getElementById("lock");
  if (!el) return;
  const dots = Array.from(el.querySelectorAll(".lock-dots i"));
  const msg = document.getElementById("lock-msg");
  const keypad = document.getElementById("keypad");
  let buf = "";
  let busy = false;

  function paint() {
    dots.forEach((d, i) => d.classList.toggle("on", i < buf.length));
  }
  function setMsg(t, ok) {
    if (!msg) return;
    msg.textContent = t || "\u00a0";
    msg.classList.toggle("ok", !!ok);
  }

  async function submit() {
    if (busy) return;
    busy = true;
    setMsg("확인 중…", true);
    try {
      const data = await decryptPin(buf);
      window.STATIC = data;
      bootStatic();
      document.body.classList.add("unlocked");
      setMsg("열렸습니다", true);
      el.classList.add("gone");
      setTimeout(() => { el.style.display = "none"; }, 280);
    } catch (e) {
      el.classList.add("shake");
      setMsg(e && e.message === "no-webcrypto"
        ? "이 브라우저에서는 잠금을 풀 수 없습니다 · 크롬에서 열어 주세요"
        : "PIN이 맞지 않습니다 · 다시 입력해 주세요");
      setTimeout(() => el.classList.remove("shake"), 430);
      buf = "";
      paint();
    } finally {
      busy = false;
    }
  }

  keypad.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || busy) return;
    const k = b.dataset.k;
    if (k === "del") { buf = buf.slice(0, -1); paint(); setMsg(""); return; }
    if (k === "clr") { buf = ""; paint(); setMsg(""); return; }
    if (/^[0-9]$/.test(k) && buf.length < 6) {
      buf += k;
      paint();
      setMsg("");
      if (buf.length === 6) submit();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (document.body.classList.contains("unlocked")) return;
    if (/^[0-9]$/.test(e.key) && buf.length < 6) {
      buf += e.key; paint(); setMsg("");
      if (buf.length === 6) submit();
    } else if (e.key === "Backspace") { buf = buf.slice(0, -1); paint(); setMsg(""); }
    else if (e.key === "Enter" && buf.length === 6) submit();
  });

  paint();
  setMsg("");
})();

/* ---------------------------------------------------------------
   6. 다시 잠그기
   --------------------------------------------------------------- */
function lockNow() {
  const el = document.getElementById("lock");
  if (el) { el.style.display = ""; el.classList.remove("gone"); }
  document.body.classList.remove("unlocked");
  showToast("다시 잠갔습니다");
  /* 화면에 남은 내용까지 지우려고 새로 연다 (서비스 워커 저장본으로 즉시 뜬다) */
  setTimeout(() => { location.reload(); }, 420);
}

/* ---------------------------------------------------------------
   7. 홈 화면에 앱 바로 설치 (PWA)
   --------------------------------------------------------------- */
let __deferredInstall = null;

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  __deferredInstall = e;
  const b = document.getElementById("install-btn");
  if (b) b.dataset.ready = "1";
});

function installApp() {
  if (__deferredInstall) {
    __deferredInstall.prompt();
    __deferredInstall.userChoice.then((c) => {
      showToast(c && c.outcome === "accepted" ? "홈 화면에 추가하는 중입니다…" : "설치를 취소했습니다");
      __deferredInstall = null;
    }).catch(() => { __deferredInstall = null; });
    return;
  }
  showToast("크롬 메뉴 ⋮ → 홈 화면에 추가를 눌러 주세요");
}

window.addEventListener("appinstalled", () => {
  __deferredInstall = null;
  showToast("홈 화면에 설치했습니다");
  const b = document.getElementById("install-btn");
  if (b) b.style.display = "none";
});

/* 피클 앱 전용 주소(pickle://)는 웹에서 열리지 않는다 — 안내만 한다 */
document.addEventListener("click", (e) => {
  const a = e.target.closest && e.target.closest('a[href^="pickle://"]');
  if (a) { e.preventDefault(); showToast("이 화면은 피클 앱 안에서 열립니다"); }
});
