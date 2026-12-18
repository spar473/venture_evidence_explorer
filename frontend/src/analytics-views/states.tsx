/** Loading, error and empty states (roadmap 2.11). Each says what is happening in plain words. */
export function LoadingState({ label }: { label: string }) {
  return (
    <div className="vee-state vee-state-loading" role="status" aria-label={label}>
      <span className="vee-skeleton" aria-hidden="true" style={{ inlineSize: "40%" }} />
      <span className="vee-skeleton" aria-hidden="true" style={{ inlineSize: "85%" }} />
      <span className="vee-skeleton" aria-hidden="true" style={{ inlineSize: "70%" }} />
      <span className="vee-state-text">{label}</span>
    </div>
  );
}

export function ErrorState({ message }: { message: string }) {
  return (
    <div className="vee-state vee-state-error" role="alert">
      <strong>Something went wrong</strong>
      <p>{message}</p>
      <button type="button" onClick={() => window.location.reload()}>
        Reload this page
      </button>
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="vee-state vee-state-empty">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}
