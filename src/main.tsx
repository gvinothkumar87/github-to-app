import { startPowerSync } from './integrations/powersync/runtime';

startPowerSync();
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './index.css'

createRoot(document.getElementById("root")!).render(<App />);
