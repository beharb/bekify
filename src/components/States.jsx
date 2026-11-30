export function Spinner({ label = 'Loading…' }) {
  return (
    <div className="state" role="status">
      <div className="spinner" />
      <span className="sr-only">{label}</span>
    </div>
  );
}

export function EmptyState({ icon, title, children, action }) {
  return (
    <div className="state state--empty">
      {icon && <div className="state__icon">{icon}</div>}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry, action }) {
  return (
    <div className="state state--error" role="alert">
      <h3>Something went wrong</h3>
      <p>{error?.message || String(error)}</p>
      <div className="row-gap">
        {onRetry && (
          <button className="btn btn--outline" onClick={onRetry}>
            Try again
          </button>
        )}
        {action}
      </div>
    </div>
  );
}

/** Skeleton placeholders shown while search results load. */
export function SkeletonRows({ count = 8 }) {
  return (
    <div className="skeleton-list" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skeleton-row">
          <div className="skeleton skeleton--thumb" />
          <div className="skeleton-row__text">
            <div className="skeleton skeleton--line" style={{ width: `${40 + ((i * 17) % 40)}%` }} />
            <div className="skeleton skeleton--line skeleton--short" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function SkeletonCards({ count = 6 }) {
  return (
    <div className="card-row" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card">
          <div className="skeleton skeleton--square" />
          <div className="skeleton skeleton--line" />
          <div className="skeleton skeleton--line skeleton--short" />
        </div>
      ))}
    </div>
  );
}
