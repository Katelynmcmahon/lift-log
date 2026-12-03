import { Component, type ReactNode } from 'react';
import { cleanDb } from '../lib/sanitize';
import { commit, getDb } from '../lib/store';
import { exportData } from '../lib/backup';
import { toast } from '../lib/toast';

interface Props { onHome: () => void; children: ReactNode }
interface State { error: unknown }

/** If any screen throws (or an event handler / promise fails), show a recovery screen instead of a blank page. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };
  static getDerivedStateFromError(error: unknown): State { return { error: error ?? new Error('Unknown error') }; }
  componentDidCatch(error: unknown) { console.error(error); }
  onWinError = (e: ErrorEvent) => { console.error(e.error ?? e.message); this.setState({ error: e.error ?? new Error(e.message) }); };
  onRejection = (e: PromiseRejectionEvent) => { console.error(e.reason); this.setState({ error: e.reason ?? new Error('Unhandled error') }); };
  componentDidMount() { window.addEventListener('error', this.onWinError); window.addEventListener('unhandledrejection', this.onRejection); }
  componentWillUnmount() { window.removeEventListener('error', this.onWinError); window.removeEventListener('unhandledrejection', this.onRejection); }

  home = () => { this.setState({ error: null }); this.props.onHome(); };
  repair = () => {
    const r = cleanDb(getDb());
    if (r && commit(r.db)) toast(r.dropped ? `Repaired – ${r.dropped} unreadable record(s) removed` : 'Data checked – nothing to repair');
    this.home();
  };

  render() {
    if (this.state.error == null) return this.props.children;
    const e = this.state.error as { message?: string };
    return (<>
      <header><h1>Something went wrong</h1></header>
      <main><div className="card">
        <p>Lift Log hit an error while drawing this screen. Your data has not been deleted.</p>
        <p className="muted">{e?.message ?? String(this.state.error)}</p>
        <button className="btn primary block" data-act="recover_home" onClick={this.home}>Back to home</button>
        <button className="btn block" style={{ marginTop: 10 }} data-act="recover_repair" onClick={this.repair}>Repair data (drops unreadable records)</button>
        <button className="btn block" style={{ marginTop: 10 }} data-act="export" onClick={() => { void exportData(); }}>Export a backup file</button>
      </div></main>
    </>);
  }
}
