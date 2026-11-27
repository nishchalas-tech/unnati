import { Routes, Route, Navigate } from 'react-router-dom';
import { RequireLeader, RequireMember } from './components/Layout';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Orders from './pages/Orders';
import NewOrder from './pages/NewOrder';
import OrderWorkspace from './pages/OrderWorkspace';
import Members from './pages/Members';
import Payouts from './pages/Payouts';
import Reliability from './pages/Reliability';
import AuditLog from './pages/AuditLog';
import Settings from './pages/Settings';
import Capabilities from './pages/Capabilities';
import MemberApp from './pages/MemberApp';
import PublicReport from './pages/PublicReport';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/r/:token" element={<PublicReport />} />
      <Route path="/me" element={<RequireMember><MemberApp /></RequireMember>} />
      <Route path="/app" element={<RequireLeader><Dashboard /></RequireLeader>} />
      <Route path="/app/orders" element={<RequireLeader><Orders /></RequireLeader>} />
      <Route path="/app/orders/new" element={<RequireLeader><NewOrder /></RequireLeader>} />
      <Route path="/app/orders/:id" element={<RequireLeader><OrderWorkspace /></RequireLeader>} />
      <Route path="/app/members" element={<RequireLeader><Members /></RequireLeader>} />
      <Route path="/app/payouts" element={<RequireLeader><Payouts /></RequireLeader>} />
      <Route path="/app/reliability" element={<RequireLeader><Reliability /></RequireLeader>} />
      <Route path="/app/audit" element={<RequireLeader><AuditLog /></RequireLeader>} />
      <Route path="/app/settings" element={<RequireLeader><Settings /></RequireLeader>} />
      <Route path="/app/capabilities" element={<RequireLeader><Capabilities /></RequireLeader>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
