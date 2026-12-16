import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/auth';
import PageSkeleton from '../ui/PageSkeleton';

/** Pages for signed-in customers only. Anyone else signs in first, then comes back to the same page. */
export default function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const { pathname, search } = useLocation();
  if (loading) return <PageSkeleton />;
  if (!user) return <Navigate to="/login" replace state={{ from: `${pathname}${search}` }} />;
  return children;
}
