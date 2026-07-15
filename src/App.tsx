import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom'
import Ide from '@/pages/Ide'
import ToolsPage from '@/pages/Tools'

export default function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<Ide />} />
        <Route path="/ide" element={<Ide />} />
        <Route path="/tools" element={<ToolsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  )
}
