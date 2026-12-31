/** Het inlogscherm. Bewust zonder gegevens van de groep: iedereen kan deze pagina zien. */
export const loginHtml = ({ origin, nonce, message }) => `<!DOCTYPE html>
<html lang="nl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>HHD</title>
<meta property="og:type" content="website">
<meta property="og:title" content="HHD">
<meta property="og:description" content="Alleen voor de groep. Open met het wachtwoord.">
<meta property="og:url" content="${origin}/">
<meta property="og:image" content="${origin}/og.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0a8f8a">
<link rel="icon" type="image/png" href="/icon.png">
<link rel="apple-touch-icon" href="/icon.png">
<style>
:root{color-scheme:light dark;--bg:#f7f9fc;--card:#fff;--ink:#1c2733;--muted:#5a697e;--line:#8a97a8;--accent:#0a7f7a;--on:#fff;--err:#b3261e}
@media (prefers-color-scheme:dark){:root{--bg:#121815;--card:#1b2420;--ink:#e7eee9;--muted:#9aa9a1;--line:#6b7a72;--accent:#4fc9a4;--on:#10201a;--err:#ff9d94}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:20px;background:var(--bg);color:var(--ink);font:400 16px/1.5 "Segoe UI",Roboto,system-ui,sans-serif}
form{width:100%;max-width:360px;background:var(--card);border-radius:14px;padding:28px 24px}
img{display:block;width:56px;height:56px;border-radius:12px}
h1{font-size:26px;line-height:1.2;margin:14px 0 4px}
p{margin:0 0 18px;color:var(--muted)}
label{display:block;font-weight:600;margin-bottom:6px}
input,button{font:inherit;width:100%;min-height:48px;border-radius:10px;padding:0 14px}
#p{background:transparent;color:inherit;border:1px solid var(--line)}
#show{width:auto;min-height:44px;padding:0;border:0;background:none;color:var(--accent);font-weight:600}
#go{border:0;margin-top:8px;background:var(--accent);color:var(--on);font-weight:600}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.err{color:var(--err);font-weight:600;margin:10px 0 0}
</style>
</head>
<body>
<form method="post" action="/login">
<img src="/icon.png" alt="">
<h1>HHD</h1>
<p>Vul het wachtwoord van de groep in. Dit toestel onthoudt het.</p>
<input type="text" name="username" value="HHD" autocomplete="username" hidden>
<label for="p">Wachtwoord</label>
<input id="p" name="password" type="password" autocomplete="current-password" autocapitalize="none" autocorrect="off" spellcheck="false" required autofocus${message ? ' aria-invalid="true" aria-describedby="m"' : ''}>
${message ? `<p class="err" id="m" role="alert">${message}</p>` : ''}
<button id="show" type="button" aria-pressed="false">Wachtwoord tonen</button>
<button id="go">Openen</button>
</form>
<script nonce="${nonce}">
const p=document.getElementById("p"),s=document.getElementById("show");
s.addEventListener("click",()=>{const on=p.type==="password";p.type=on?"text":"password";s.setAttribute("aria-pressed",on);s.textContent=on?"Wachtwoord verbergen":"Wachtwoord tonen";p.focus()});
</script>
</body>
</html>`;
