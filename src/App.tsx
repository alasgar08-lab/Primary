import { useApp } from './store';
import { useAutosave } from './project/autosave';
import { Welcome } from './pages/Welcome';
import { Shell } from './components/Shell';
import { ModelPage } from './pages/ModelPage';
import { SitePage } from './pages/SitePage';
import { CranesPage } from './pages/CranesPage';
import { LogisticsPage } from './pages/LogisticsPage';
import { OptimizePage } from './pages/OptimizePage';
import { Placeholder } from './pages/Placeholder';
import { ResultsPage } from './pages/ResultsPage';
import { SimulationPage } from './pages/SimulationPage';

export function App() {
  const project = useApp((s) => s.project);
  const page = useApp((s) => s.page);
  useAutosave();
  if (!project) return <Welcome />;
  return (
    <Shell>
      {/* Model and site pages stay mounted so the 3D scene and plan view survive page switches. */}
      <div className="page" hidden={page !== 'model'}><ModelPage /></div>
      <div className="page" hidden={page !== 'site'}><SitePage /></div>
      {page === 'cranes' && <div className="page scroll"><CranesPage /></div>}
      {page === 'logistics' && <div className="page scroll"><LogisticsPage /></div>}
      {page === 'optimize' && <div className="page scroll"><OptimizePage /></div>}
      {page === 'results' && <div className="page scroll"><ResultsPage /></div>}
      {page === 'simulation' && <div className="page"><SimulationPage /></div>}
      {!['model', 'site', 'cranes', 'logistics', 'optimize', 'results', 'simulation'].includes(page) && <div className="page"><Placeholder /></div>}
    </Shell>
  );
}
