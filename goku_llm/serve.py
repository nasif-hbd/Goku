"""A small web chat for a trained model.

    python -m goku_llm serve --model runs/goku-10b-dpo/final --device cuda
    # then open http://127.0.0.1:8000

This is for personal use and demos: one conversation is generated at a time,
and there is no login. It listens on 127.0.0.1 unless you pass --host, so put
it behind authentication before exposing it. For many users, export the model
and serve it with vLLM instead (see the README).
"""

# No `from __future__ import annotations` here: FastAPI must see the real request model classes.
import argparse
import queue
import threading

from .data.conversations import ROLES, encode_chat
from .generate import generate
from .tokenizer import GokuTokenizer, IncrementalDecoder

PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Goku</title>
<style>
:root{color-scheme:light dark;--bg:#fafaf9;--fg:#1c1917;--muted:#78716c;--user:#e7e5e4;--line:#d6d3d1;--accent:#ea580c}
@media (prefers-color-scheme:dark){:root{--bg:#1c1917;--fg:#f5f5f4;--muted:#a8a29e;--user:#292524;--line:#44403c}}
*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,sans-serif;background:var(--bg);color:var(--fg);
display:flex;flex-direction:column;height:100vh}
header{padding:12px 20px;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:12px}
header b{font-size:18px}header span{color:var(--muted);font-size:14px}header button{margin-left:auto}
#log{flex:1;overflow-y:auto;padding:20px;max-width:780px;width:100%;margin:0 auto}
.msg{margin:0 0 18px;white-space:pre-wrap;word-wrap:break-word}
.user{background:var(--user);padding:10px 14px;border-radius:12px;margin-left:15%}
.assistant::before{content:"Goku";display:block;font-weight:600;color:var(--accent);font-size:13px}
form{display:flex;gap:8px;padding:14px 20px;border-top:1px solid var(--line);max-width:780px;width:100%;margin:0 auto}
textarea{flex:1;resize:none;font:inherit;padding:10px 12px;border-radius:10px;border:1px solid var(--line);
background:transparent;color:inherit;min-height:46px;max-height:200px}
button{font:inherit;padding:8px 16px;border-radius:10px;border:1px solid var(--line);background:var(--fg);
color:var(--bg);cursor:pointer}button:disabled{opacity:.5;cursor:default}
header button{background:transparent;color:var(--fg)}
</style></head><body>
<header><b>Goku</b><span>runs entirely on your own model</span><button id="new" type="button">New chat</button></header>
<div id="log"></div>
<form id="f"><textarea id="q" rows="1" placeholder="Message Goku" autofocus></textarea>
<button id="send">Send</button></form>
<script>
const log=document.getElementById('log'),q=document.getElementById('q'),send=document.getElementById('send');
let messages=[];
function add(role,text){const d=document.createElement('div');d.className='msg '+role;d.textContent=text;
log.appendChild(d);log.scrollTop=log.scrollHeight;return d}
document.getElementById('new').onclick=()=>{messages=[];log.innerHTML='';q.focus()};
q.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();
document.getElementById('f').requestSubmit()}});
document.getElementById('f').onsubmit=async e=>{e.preventDefault();const text=q.value.trim();if(!text||send.disabled)return;
q.value='';messages.push({role:'user',content:text});add('user',text);const out=add('assistant','');
send.disabled=true;let answer='';
try{const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},
body:JSON.stringify({messages})});if(!r.ok)throw new Error(await r.text());
const reader=r.body.getReader(),dec=new TextDecoder();
for(;;){const {done,value}=await reader.read();if(done)break;answer+=dec.decode(value,{stream:true});
out.textContent=answer;log.scrollTop=log.scrollHeight}
messages.push({role:'assistant',content:answer})}
catch(err){out.textContent='Error: '+err.message;messages.pop()}
finally{send.disabled=false;q.focus()}};
</script></body></html>"""


def create_app(model, tok: GokuTokenizer, max_tokens_limit: int = 2048):
    from fastapi import FastAPI, HTTPException
    from fastapi.responses import HTMLResponse, StreamingResponse
    from pydantic import BaseModel

    lock = threading.Lock()

    class Message(BaseModel):
        role: str
        content: str

    class ChatRequest(BaseModel):
        messages: list[Message]
        max_tokens: int = 512
        temperature: float = 0.7
        top_p: float = 0.9

    app = FastAPI(title="Goku")

    @app.get("/", response_class=HTMLResponse)
    def index() -> str:
        return PAGE

    @app.post("/api/chat")
    def chat(req: ChatRequest):
        msgs = [m.model_dump() for m in req.messages]
        if not msgs or any(m["role"] not in ROLES for m in msgs):
            raise HTTPException(400, f"messages must be non-empty with roles in {ROLES}")
        max_new = max(1, min(req.max_tokens, max_tokens_limit, model.cfg.max_seq_len // 2))
        ids = encode_chat(tok, msgs, add_generation_prompt=True)[-(model.cfg.max_seq_len - max_new):]
        out: queue.Queue = queue.Queue()

        def work():
            dec = IncrementalDecoder(tok)

            def on_token(t):
                if t not in (tok.im_end_id, tok.eos_id):
                    piece = dec.add(t)
                    if piece:
                        out.put(piece)
            try:
                with lock:
                    generate(model, ids, max_new_tokens=max_new, temperature=req.temperature, top_p=req.top_p,
                             stop_ids={tok.im_end_id, tok.eos_id}, on_token=on_token)
                out.put(dec.flush())
            except Exception as e:  # surface errors to the page instead of hanging it
                out.put(f"\n[error: {e}]")
            finally:
                out.put(None)

        threading.Thread(target=work, daemon=True).start()

        def stream():
            while (piece := out.get()) is not None:
                if piece:
                    yield piece

        return StreamingResponse(stream(), media_type="text/plain; charset=utf-8")

    return app


def main(argv=None) -> None:
    import uvicorn

    from .chat import add_model_args, pick_device, pick_dtype
    from .load import load_model

    ap = argparse.ArgumentParser(prog="goku_llm serve", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    add_model_args(ap)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8000)
    a = ap.parse_args(argv)
    device = pick_device(a.device)
    model, tok = load_model(a.model, device=device, dtype=pick_dtype(a.dtype, device))
    print(f"Goku is listening on http://{a.host}:{a.port}")
    uvicorn.run(create_app(model, tok), host=a.host, port=a.port, log_level="warning")
