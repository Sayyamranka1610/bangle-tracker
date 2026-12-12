import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AppProvider } from './store/AppContext';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import Login from './pages/Login';
import Orders from './pages/Orders';
import Dashboard from './pages/Dashboard';
import Designs from './pages/Designs';
import Analytics from './pages/Analytics';
import Audit from './pages/Audit';
import Users from './pages/Users';
import Vendors from './pages/Vendors';
import Masters from './pages/Masters';
import Pooling from './pages/Pooling';
import Library from './pages/Library';
import KarigarHistory from './pages/KarigarHistory';
import FollowUps from './pages/FollowUps';
import KarigarTracker from './pages/KarigarTracker';
import LightboxProvider from './components/Lightbox';

export default function App() {
  return (
    <AppProvider>
      <LightboxProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<ProtectedRoute />}>
            <Route element={<Layout />}>
              <Route index element={<Navigate to="/orders" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/orders"    element={<Orders />} />
              <Route path="/designs"   element={<Designs />} />
              <Route path="/vendors"   element={<Vendors />} />
              <Route path="/masters"   element={<Masters />} />
              <Route path="/pooling"   element={<Pooling />} />
              <Route path="/library"   element={<Library />} />
              <Route path="/karigar-history" element={<KarigarHistory />} />
              <Route path="/followups" element={<FollowUps />} />
              <Route path="/karigar-tracker" element={<KarigarTracker />} />
              <Route path="/analytics" element={<Analytics />} />
              <Route element={<ProtectedRoute requiredRole="owner" />}>
                <Route path="/users" element={<Users />} />
                <Route path="/audit" element={<Audit />} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/orders" replace />} />
        </Routes>
      </BrowserRouter>
      </LightboxProvider>
    </AppProvider>
  );
}
