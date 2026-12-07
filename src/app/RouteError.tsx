import { isRouteErrorResponse, Link, useRouteError } from 'react-router-dom';

export function RouteError() {
  const err = useRouteError();
  const msg = isRouteErrorResponse(err) ? `${err.status} ${err.statusText}` : err instanceof Error ? err.message : String(err);
  return (
    <main className="content">
      <div className="card stack">
        <h1>Something went wrong</h1>
        <p className="muted">{msg}</p>
        <div className="row">
          <button onClick={() => location.reload()}>Reload</button>
          <Link to="/">Back to dashboard</Link>
        </div>
      </div>
    </main>
  );
}
