import { useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { loadDataset, type Dataset } from './lib/data';
import { Home } from './pages/Home';
import { Admin } from './pages/Admin';
import { Location } from './pages/Location';

function HomeRoute() {
  const [data, setData] = useState<Dataset | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    loadDataset().then(setData, (e) => setError(e?.message ?? String(e)));
  }, []);
  if (error) return <p className="boot err" role="alert">Could not load projects: {error}</p>;
  if (!data) return <p className="boot">Loading projects…</p>;
  return <Home data={data} />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/admin/*" element={<Admin />} />
        <Route path="/location" element={<Location />} />
        <Route path="*" element={<HomeRoute />} />
      </Routes>
    </BrowserRouter>
  );
}
