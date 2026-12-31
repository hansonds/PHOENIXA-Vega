import http.server,os,socketserver
os.chdir('/tmp/www')
class H(http.server.SimpleHTTPRequestHandler):
  def do_POST(s):
    b=s.rfile.read(int(s.headers.get('Content-Length',0))).decode(errors='replace')
    open('/tmp/applog.txt','a').write(b.replace('\n',' | ')+'\n'); s.send_response(200); s.send_header('Content-Length','0'); s.end_headers()
  def log_message(s,*a): pass
class S(socketserver.ThreadingMixIn,http.server.HTTPServer): daemon_threads=True
S(('0.0.0.0',8900),H).serve_forever()
