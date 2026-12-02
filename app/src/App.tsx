import { HashRouter, Route, Routes, Navigate } from 'react-router-dom'
import { Shell } from './components/Shell'
import Landing from './pages/Landing'
import { routes } from './routes'

// Hash routing so deep links work on static hosting (GitHub Pages).
export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<Landing />} />
          {routes.map(({ path, Page }) => (
            <Route key={path} path={path} element={<Page />} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
