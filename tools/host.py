import http.server,os,socketserver,re
os.chdir('/tmp/www')
class H(http.server.SimpleHTTPRequestHandler):
  protocol_version='HTTP/1.1'
  def do_POST(s):
    b=s.rfile.read(int(s.headers.get('Content-Length',0))).decode(errors='replace')
    open('/tmp/applog.txt','a').write(b.replace('\n',' | ')+'\n'); s.send_response(200); s.send_header('Content-Length','0'); s.end_headers()
  def do_GET(s):
    p=s.path.split('?')[0]; f='.'+p
    if not re.search(r'\.(mp4|mkv)$',p): return super().do_GET()
    n=os.path.getsize(f); r=s.headers.get('Range'); a,b=0,n-1
    if r: m=re.match(r'bytes=(\d*)-(\d*)',r); a=int(m[1] or 0); b=int(m[2]) if m[2] else n-1
    open('/tmp/applog.txt','a').write(f'HTTP {s.command} {s.path} range={r} ua={s.headers.get("User-Agent")}\n')
    s.send_response(206 if r else 200); s.send_header('Content-Type','video/x-matroska' if f.endswith('mkv') else 'video/mp4'); s.send_header('Accept-Ranges','bytes'); s.send_header('Content-Length',str(b-a+1))
    if r: s.send_header('Content-Range',f'bytes {a}-{b}/{n}')
    s.end_headers()
    with open(f,'rb') as h:
      h.seek(a); left=b-a+1
      try:
        while left>0:
          d=h.read(min(65536,left)); s.wfile.write(d); left-=len(d)
      except Exception as e: open('/tmp/applog.txt','a').write(f'HTTP closed after {b-a+1-left}\n')
  def log_message(s,*a): pass
class S(socketserver.ThreadingMixIn,http.server.HTTPServer): daemon_threads=True
S(('0.0.0.0',8900),H).serve_forever()
