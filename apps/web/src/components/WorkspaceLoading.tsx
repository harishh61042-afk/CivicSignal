export function WorkspaceLoading({ label = 'Loading' }: { label?: string }) {
  return <div className="loading-state" role="status"><span className="spinner"/><span>{label}…</span></div>;
}
