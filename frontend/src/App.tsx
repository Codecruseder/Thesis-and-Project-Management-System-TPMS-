import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
} from 'react-router-dom'
import { Navbar } from './components/Navbar'
import { ProtectedRoute } from './components/ProtectedRoute'
import { AuthProvider } from './context/AuthContext'
import { HomePage } from './pages/HomePage'
import { LoginPage } from './pages/LoginPage'
import { ProfilePage } from './pages/ProfilePage'
import { RegisterPage } from './pages/RegisterPage'
import { AdminDashboard } from './pages/dashboards/AdminDashboard'
import { CoordinatorDashboard } from './pages/dashboards/CoordinatorDashboard'
import { DefensePanelDashboard } from './pages/dashboards/DefensePanelDashboard'
import { FacultyDashboard } from './pages/dashboards/FacultyDashboard'
import { StudentDashboard } from './pages/dashboards/StudentDashboard'
import { FacultyDetailPage } from './pages/faculty/FacultyDetailPage'
import { FacultyDirectoryPage } from './pages/faculty/FacultyDirectoryPage'
import { FacultyManagementPage } from './pages/faculty/FacultyManagementPage'
import { FacultyOpportunitiesPage } from './pages/research/FacultyOpportunitiesPage'
import { OpportunitiesPage } from './pages/research/OpportunitiesPage'
import { OpportunityDetailPage } from './pages/research/OpportunityDetailPage'

function StandardShell() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar />
      <Outlet />
    </div>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<StandardShell />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/login" element={<LoginPage />} />

            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/dashboard/defense-panel"
              element={
                <ProtectedRoute allowedRoles={['DEFENSE_PANEL']}>
                  <DefensePanelDashboard />
                </ProtectedRoute>
              }
            />
          </Route>

          {/* Student Dashboard, Faculty Directory & Research Opportunities */}
          <Route
            path="/dashboard/student"
            element={
              <ProtectedRoute allowedRoles={['STUDENT']}>
                <StudentDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty"
            element={
              <ProtectedRoute allowedRoles={['STUDENT']}>
                <FacultyDirectoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty/:id"
            element={
              <ProtectedRoute allowedRoles={['STUDENT', 'FACULTY']}>
                <FacultyDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/opportunities"
            element={
              <ProtectedRoute allowedRoles={['STUDENT']}>
                <OpportunitiesPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/opportunities/:id"
            element={
              <ProtectedRoute allowedRoles={['STUDENT', 'FACULTY']}>
                <OpportunityDetailPage />
              </ProtectedRoute>
            }
          />

          {/* Faculty Dashboard & Opportunity Management */}
          <Route
            path="/dashboard/faculty"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']}>
                <FacultyDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty/opportunities"
            element={
              <ProtectedRoute allowedRoles={['FACULTY']}>
                <FacultyOpportunitiesPage />
              </ProtectedRoute>
            }
          />

          {/* Admin & Coordinator Dashboards + Faculty Management use the university sidebar + topbar shell */}
          <Route
            path="/dashboard/admin"
            element={
              <ProtectedRoute allowedRoles={['ADMIN']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/coordinator"
            element={
              <ProtectedRoute allowedRoles={['COORDINATOR']}>
                <CoordinatorDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/faculty-management"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'COORDINATOR']}>
                <FacultyManagementPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
