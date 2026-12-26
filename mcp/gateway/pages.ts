import { isLoopback, type Client } from "./clients"

// Halaman login dan izin di browser. Rupanya mengikuti halaman login aplikasi.

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)

const CSS = `
:root {
  color-scheme: light dark;
  --background: light-dark(oklch(1 0 0), oklch(0.145 0 0));
  --foreground: light-dark(oklch(0.145 0 0), oklch(0.985 0 0));
  --primary: light-dark(oklch(0.205 0 0), oklch(0.922 0 0));
  --on-primary: light-dark(oklch(0.985 0 0), oklch(0.205 0 0));
  --muted: light-dark(oklch(0.97 0 0), oklch(0.269 0 0));
  --quiet: light-dark(oklch(0.556 0 0), oklch(0.708 0 0));
  --border: light-dark(oklch(0.922 0 0), oklch(1 0 0 / 15%));
  --destructive: light-dark(oklch(0.577 0.245 27.325), oklch(0.704 0.191 22.216));
  --ring: light-dark(oklch(0.708 0 0), oklch(0.556 0 0));
}
* { box-sizing: border-box; margin: 0; }
body {
  min-height: 100svh; display: flex;
  background: var(--background); color: var(--foreground);
  font: 14px/1.5 "Inter Variable", Inter, system-ui, sans-serif;
}
aside {
  position: sticky; top: 0; height: 100svh; width: 53%; padding: 0 48px 64px;
  display: flex; flex-direction: column; justify-content: flex-end; align-items: center;
  text-align: center; border-right: 1px solid var(--border);
  background: linear-gradient(to bottom left, var(--muted), var(--background));
}
.tile {
  display: flex; align-items: center; justify-content: center; width: 72px; height: 72px;
  margin-bottom: 32px; background: color-mix(in oklab, var(--foreground) 6%, transparent);
}
.tile img { width: 40px; height: 40px; }
.message { max-width: 420px; font-size: 24px; font-weight: 600; letter-spacing: -0.02em; margin-bottom: 16px; }
.message + p { max-width: 384px; color: var(--quiet); }
.side { flex: 1; min-width: 0; display: flex; flex-direction: column; padding: 28px; }
.brand { display: flex; align-items: center; gap: 8px; font-weight: 600; }
.brand img { width: 24px; height: 24px; }
.middle { flex: 1; display: flex; align-items: center; justify-content: center; padding: 32px 0; }
main { width: 100%; max-width: 352px; display: grid; gap: 20px; }
@media (max-width: 767px) { aside { display: none; } }
h1 { font-size: 24px; line-height: 1.3; font-weight: 600; text-align: center; overflow-wrap: anywhere; }
.quiet { color: var(--quiet); font-size: 13px; overflow-wrap: anywhere; }
.quiet strong { color: var(--foreground); font-weight: 500; }
form { display: grid; gap: 20px; }
label.field { display: grid; gap: 6px; font-weight: 500; font-size: 13px; }
input:not([type=radio], [type=checkbox]) {
  height: 38px; width: 100%; padding: 4px 10px; font: inherit; font-size: 16px;
  color: inherit; background: transparent; border: 1px solid var(--border);
}
fieldset { border: 1px solid var(--border); padding: 0; min-width: 0; }
.name { margin-bottom: 6px; font-weight: 500; font-size: 13px; }
.choice { display: flex; gap: 10px; padding: 10px 12px; cursor: pointer; }
.choice + .choice { border-top: 1px solid var(--border); }
.choice input { margin-top: 3px; accent-color: var(--primary); flex-shrink: 0; }
.choice span { min-width: 0; overflow-wrap: anywhere; }
.pages { max-height: 216px; overflow-y: auto; }
.pages .choice { padding: 6px 12px; border: 0; }
.buttons { display: grid; gap: 8px; }
button {
  height: 38px; font: inherit; font-weight: 500; cursor: pointer;
  border: 1px solid transparent; background: var(--primary); color: var(--on-primary);
}
button:hover { opacity: 0.85; }
button.second { background: transparent; color: inherit; border-color: var(--border); }
button.second:hover { background: var(--muted); opacity: 1; }
:focus-visible { outline: 2px solid var(--ring); outline-offset: 1px; }
[role=alert] { color: var(--destructive); font-size: 13px; }
`

export type Html = { nonce: string; html: string }

const layout = (nonce: string, title: string, body: string): Html => ({
  nonce,
  html: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escape(title)} · WekanzSpace</title>
<style nonce="${nonce}">${CSS}</style>
</head>
<body>
<aside><div class="tile"><img src="/logo.png" alt=""></div>
<p class="message">Let your agent help</p>
<p>Connect Claude to read and update your workspace. Every change can be undone.</p></aside>
<div class="side">
<p class="brand"><img src="/logo.png" alt="">WekanzSpace</p>
<div class="middle"><main>${body}</main></div>
</div>
</body>
</html>`,
})

const heading = (title: string) => `<h1>${escape(title)}</h1>`

/** Nama aplikasi bisa dipalsukan, sedangkan alamat kembalinya tidak. */
const destination = (redirect: string) =>
  `<p class="quiet">Afterwards you return to ${
    isLoopback(redirect)
      ? "<strong>an app on this device</strong>. Only continue if you just started this from that app."
      : `<strong>${escape(new URL(redirect).host)}</strong>. Only continue if you know this address; the app chose its own name.`
  }</p>`

const problem = (error: string) =>
  error && `<p role="alert">${escape(error)}</p>`

type Shown = {
  nonce: string
  request: string
  client: Client
  redirect: string
}

export const loginPage = (
  { nonce, request, client, redirect }: Shown,
  { email = "", error = "" } = {}
) =>
  layout(
    nonce,
    "Log in",
    `${heading(`Connect ${client.name}`)}
${destination(redirect)}
<form method="post" action="/oauth/login">
<input type="hidden" name="request" value="${request}">
<label class="field">Email
<input name="email" type="email" required autocomplete="username" value="${escape(email)}"${email ? "" : " autofocus"}></label>
<label class="field">Password
<input name="password" type="password" required autocomplete="current-password"${email ? " autofocus" : ""}></label>
${problem(error)}
<div class="buttons"><button>Continue</button></div>
</form>`
  )

export type TopPage = { id: string; title: string }

export const consentPage = (
  { nonce, request, client, redirect }: Shown,
  email: string,
  pages: TopPage[],
  mayWrite: boolean,
  error = ""
) =>
  layout(
    nonce,
    "Allow access",
    `${heading(`Allow ${client.name}?`)}
<p class="quiet">It gets access to <strong>${escape(email)}</strong>.</p>
${destination(redirect)}
<form method="post" action="/oauth/consent">
<input type="hidden" name="request" value="${request}">
<input type="hidden" name="zone" id="zone">
<div><p class="name" id="can">It can</p>
<fieldset role="radiogroup" aria-labelledby="can">
<label class="choice"><input type="radio" name="scope" value="read" checked><span>Only read</span></label>
${
  mayWrite
    ? `<label class="choice"><input type="radio" name="scope" value="write"><span>Read and make changes<br><span class="quiet">Nothing is deleted for good. You can see what it changed in Settings.</span></span></label>`
    : ""
}
</fieldset></div>
${
  pages.length > 0
    ? `<div><p class="name" id="pages">In these pages, and everything inside them</p>
<fieldset class="pages" aria-labelledby="pages">
${pages
  .map(
    ({ id, title }) =>
      `<label class="choice"><input type="checkbox" name="page" value="${escape(id)}" checked><span>${escape(title)}</span></label>`
  )
  .join("\n")}
</fieldset></div>`
    : ""
}
${problem(error)}
<div class="buttons"><button name="answer" value="allow">Allow</button>
<button name="answer" value="deny" class="second">Cancel</button></div>
</form>
<p class="quiet">You can change the pages or disconnect it at any time, in Settings under Connected apps. Changing your password disconnects it too.</p>
<script nonce="${nonce}">document.getElementById("zone").value = Intl.DateTimeFormat().resolvedOptions().timeZone</script>`
  )

export const errorPage = (nonce: string, message: string) =>
  layout(
    nonce,
    "Couldn’t connect",
    `${heading("Couldn’t connect")}<p>${escape(message)}</p>
<p class="quiet">Go back to your app and connect again.</p>`
  )
