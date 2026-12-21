"""Runs the CRM's own request handler without a network socket.

The browser demo engine calls handle(method, path, headers, body) for every
/api/ request; the real CRMHandler answers exactly as the desktop server would.
"""
import email.message
import io

import crm_server


def handle(method, path, headers, body=b''):
    h = crm_server.CRMHandler.__new__(crm_server.CRMHandler)
    msg = email.message.Message()
    for k, v in (headers or {}).items():
        msg[k] = v
    body = body.encode('utf-8') if isinstance(body, str) else bytes(body or b'')
    if body and 'Content-Length' not in msg:
        msg['Content-Length'] = str(len(body))
    h.headers, h.path, h.command = msg, path, method
    h.request_version, h.requestline = 'HTTP/1.1', '%s %s HTTP/1.1' % (method, path)
    h.client_address, h.close_connection, h.server = ('127.0.0.1', 0), True, None
    h.rfile, h.wfile = io.BytesIO(body), io.BytesIO()
    getattr(h, 'do_' + method)()
    raw = h.wfile.getvalue()
    head, _, payload = raw.partition(b'\r\n\r\n')
    lines = head.decode('latin-1').split('\r\n')
    status = int(lines[0].split()[1]) if lines and lines[0] else 500
    hdrs = {}
    for line in lines[1:]:
        if ': ' in line:
            k, v = line.split(': ', 1)
            hdrs[k] = v
    return status, hdrs, payload
