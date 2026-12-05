import { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import type { Nav, Tab, View } from './nav';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header, ToastHost } from './components/common';
import { isBusy } from './lib/idle';
import { IS_PREVIEW } from './lib/version';
import { WorkoutsTab } from './screens/WorkoutsTab';
import { HistoryTab } from './screens/HistoryTab';
import { ExercisesTab } from './screens/ExercisesTab';
import { HealthTab } from './screens/HealthTab';
import { BackupTab } from './screens/BackupTab';
import { WorkoutEditor } from './screens/WorkoutEditor';
import { SessionScreen } from './screens/SessionScreen';
import { ExerciseScreen } from './screens/ExerciseScreen';
import { useAutoLink } from './garmin/useAutoLink';

const TABS: [Tab, string][] = [['workouts', 'Workouts'], ['history', 'History'], ['exercises', 'Exercises'], ['health', 'Health'], ['backup', 'Sync']];
const TITLES: Record<Tab, string> = { workouts: 'Workouts', history: 'History', exercises: 'Exercises', health: 'Health', backup: 'Sync & backup' };

/** When a new version has been downloaded, reload into it, but only while you're idle (home screen, no open form). */
function UpdateWatcher({ idle }: { idle: boolean }) {
  const { needRefresh: [need], updateServiceWorker } = useRegisterSW();
  const idleRef = useRef(idle);
  idleRef.current = idle;
  useEffect(() => {
    if (!need) return;
    const tryNow = () => { if (idleRef.current && !isBusy()) void updateServiceWorker(true); };
    tryNow();
    const t = setInterval(tryNow, 2000);
    return () => clearInterval(t);
  }, [need, updateServiceWorker]);
  return null;
}

export default function App() {
  useAutoLink();
  const [tab, setTabState] = useState<Tab>('workouts');
  const [view, setView] = useState<View>(null);
  const nav: Nav = {
    tab, view,
    setTab: t => { setTabState(t); setView(null); },
    go: v => setView(v),
    back: () => setView(null),
    finish: t => { setTabState(t); setView(null); }
  };
  const home = useCallback(() => { setTabState('workouts'); setView(null); }, []);
  useEffect(() => { window.scrollTo?.(0, 0); }, [tab, view]);

  let body;
  if (view?.name === 'wedit') body = <WorkoutEditor key={view.id ?? 'new'} id={view.id} nav={nav} />;
  else if (view?.name === 'session') body = <SessionScreen init={view.init} nav={nav} />;
  else if (view?.name === 'exercise') body = <ExerciseScreen key={view.id} id={view.id} nav={nav} />;
  else {
    const Tab = { workouts: WorkoutsTab, history: HistoryTab, exercises: ExercisesTab, health: HealthTab, backup: BackupTab }[tab] as (p: { nav: Nav }) => React.ReactNode;
    body = (<>
      <Header title={TITLES[tab]} />
      <main><Tab nav={nav} /></main>
      <nav className="tabbar">
        {TABS.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => nav.setTab(k)}>{l}</button>)}
      </nav>
    </>);
  }
  return (
    <div id="app">
      {IS_PREVIEW && <div className="previewbar">PREVIEW build – separate data, cloud sync off</div>}
      <ErrorBoundary onHome={home}>{body}</ErrorBoundary>
      <ToastHost />
      <UpdateWatcher idle={view === null} />
    </div>
  );
}
