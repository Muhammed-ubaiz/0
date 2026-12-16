import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { setAlertNavigate } from '../../lib/alert';

/** Lets links inside pop-up messages (lib/alert.js) use the router. Rendered once, in App. */
export default function AlertHost() {
  const navigate = useNavigate();
  useEffect(() => {
    setAlertNavigate(navigate);
    return () => setAlertNavigate(null);
  }, [navigate]);
  return null;
}
