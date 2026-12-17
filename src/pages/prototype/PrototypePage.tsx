import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Spin } from 'antd';
import { useLocation, useNavigate } from 'react-router';
import { applicationRoute, canonicalRoute, documentURL, isPrototypePath, prototypePages } from './routes';
import './prototype-page.css';

/**
 * Host the supplied V3.0 documents without changing their DOM, styles or controllers.
 * The document owns its local history; replacing the outer URL avoids adding a
 * second history entry for every navigation inside the document.
 */
export function PrototypePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const frame = useRef<HTMLIFrameElement>(null);
  const disconnect = useRef<() => void>(() => {});
  const outer = useRef(location.pathname + location.search + location.hash);
  outer.current = location.pathname + location.search + location.hash;
  const origin = window.location.origin;
  const [source] = useState(() => documentURL(outer.current, origin) || '');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const title = isPrototypePath(location.pathname) ? prototypePages[location.pathname].title : '规衡 AI';

  const retry = useCallback(() => {
    setError('');
    setLoading(true);
    if (frame.current) frame.current.src = documentURL(outer.current, origin) || source;
  }, [origin, source]);

  const loaded = useCallback(() => {
    disconnect.current();
    const win = frame.current?.contentWindow;
    if (!win) return;
    try {
      if (!applicationRoute(win.location.href, origin)) {
        setError('页面地址无法识别，请重新打开。');
        setLoading(false);
        return;
      }
      const sync = () => {
        const route = applicationRoute(win.location.href, origin);
        if (!route) return;
        document.title = win.document.title || '规衡 AI';
        if (canonicalRoute(outer.current, origin) !== route) {
          // Child navigation already created (or replaced) its history entry.
          navigate(route, { replace: true });
        }
      };
      const history = win.history;
      const push = history.pushState;
      const replace = history.replaceState;
      history.pushState = function (...args: Parameters<History['pushState']>) {
        push.apply(this, args);
        sync();
      };
      history.replaceState = function (...args: Parameters<History['replaceState']>) {
        replace.apply(this, args);
        sync();
      };
      win.addEventListener('popstate', sync);
      win.addEventListener('hashchange', sync);
      disconnect.current = () => {
        history.pushState = push;
        history.replaceState = replace;
        win.removeEventListener('popstate', sync);
        win.removeEventListener('hashchange', sync);
      };
      setLoading(false);
      setError('');
      sync();
    } catch {
      setError('页面加载失败，请检查连接后重试。');
      setLoading(false);
    }
  }, [navigate, origin]);

  // The browser traverses the child document's own history. Reloading its src
  // in response to the parent's popstate can discard forward entries (notably
  // in Chromium 148). Synchronize the outer URL without navigating the child.
  useEffect(() => () => disconnect.current(), []);

  return (
    <div className="prototype-host" data-prototype-version="3.0">
      {loading && <div className="prototype-host-loading" role="status"><Spin tip="正在加载页面"><span /></Spin></div>}
      {error && <div className="prototype-host-error"><Alert type="error" message={error} action={<Button onClick={retry}>重试</Button>} /></div>}
      <iframe
        ref={frame}
        className="prototype-document"
        title={title}
        src={source}
        onLoad={loaded}
        onError={() => { setLoading(false); setError('页面加载失败，请重试。'); }}
      />
    </div>
  );
}
